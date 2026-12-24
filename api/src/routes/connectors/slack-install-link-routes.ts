import type { Context, Hono, Next } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../../database.js';
import { BAD_CURSOR_MESSAGE, pageQuery, readPage } from '../../lib/paging.js';
import { webAppUrl } from '../../lib/web-url.js';
import { rateLimit } from '../../middleware/rate-limit.js';
import { orgContext } from '../../middleware/org-context.js';
import { requireConnectorAdmin } from '../../middleware/space-access.js';
import { listSlackInstallLinksPage } from '../../repositories/slack-install-links.js';
import {
  cancelInstallLink,
  createInstallLink,
  connectViaLink,
  isInstallLinkLive,
  slackConfigured,
  SLACK_NOT_SET_UP,
  linkSecretFromState,
  linkStateFor,
  requestInstallByEmail,
} from '../../services/slack-install-links.js';
import { buildSlackInstallUrl } from '../../services/slack-connector.js';
import type { HonoEnv } from '../../hono-types.js';
import { refuseSpaceTheCallerCannotManage } from './home-space.js';

const createBody = z.object({ spaceId: z.string().uuid().optional() });
const openBody = z.object({
  secret: z
    .string()
    .min(20)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/),
});
const requestBody = createBody.extend({
  adminEmail: z.string().email(),
  workspaceName: z.string().max(100).optional(),
});

export const donePage = (status: 'done' | 'expired' | 'failed', workspace?: string) =>
  `${webAppUrl()}/slack-install-done?status=${status}${workspace ? `&workspace=${encodeURIComponent(workspace)}` : ''}`;

/** The callback for an install that began with a link: no sign-in, the link names the organisation. Any other state goes on. */
export async function handleLinkCallback(c: Context, next: Next) {
  const { code, state, error } = c.req.query();
  const secret = state ? linkSecretFromState(state) : undefined;
  if (!secret) return next();
  if (error || !code) return c.redirect(donePage('failed'));
  try {
    const done = await connectViaLink(getDb(), code, secret);
    return c.redirect(done.ok ? donePage('done', done.workspaceName) : donePage('failed'));
  } catch (err) {
    console.error('[Slack install link] callback failed:', err);
    return c.redirect(donePage('failed'));
  }
}

/** Install links for Slack: made by an Org Owner or Org Admin, opened by a workspace admin with no sign-in. */
export function addInstallLinkRoutes(route: Hono<HonoEnv>) {
  route.post('/install-links', orgContext, requireConnectorAdmin, zValidator('json', createBody), async (c) => {
    const caller = { orgId: c.get('orgId'), userId: c.get('userId') };
    const spaceId = c.req.valid('json').spaceId;
    const refused = await refuseSpaceTheCallerCannotManage({ ...caller, orgRole: c.get('orgRole') }, spaceId);
    if (refused) return c.json({ error: refused.error }, refused.status);
    const made = await createInstallLink(getDb(), caller, spaceId ?? null);
    if (!made.ok) return c.json({ error: made.error }, made.status);
    return c.json({ id: made.id, url: made.url, expiresAt: made.expiresAt.toISOString() }, 201);
  });

  route.get('/install-links', orgContext, requireConnectorAdmin, zValidator('query', pageQuery), async (c) => {
    const page = await readPage(c.req.valid('query'), 'time', (p) =>
      listSlackInstallLinksPage(getDb(), c.get('orgId'), p),
    );
    if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    return c.json({
      nextCursor: page.nextCursor,
      ...(page.total !== undefined && { total: page.total }),
      links: page.items.map((l) => ({
        id: l.id,
        spaceId: l.spaceId,
        createdAt: l.createdAt.toISOString(),
        expiresAt: l.expiresAt.toISOString(),
      })),
    });
  });

  route.delete(
    '/install-links/:id',
    orgContext,
    requireConnectorAdmin,
    zValidator('param', z.object({ id: z.string().uuid() })),
    async (c) => {
      const caller = { orgId: c.get('orgId'), userId: c.get('userId') };
      if (!(await cancelInstallLink(getDb(), caller, c.req.valid('param').id))) {
        return c.json({ error: 'We could not find that link.' }, 404);
      }
      return c.json({ ok: true });
    },
  );

  route.post('/install-link/open', rateLimit(30), zValidator('json', openBody), async (c) => {
    if (!slackConfigured()) return c.json({ error: SLACK_NOT_SET_UP }, 503);
    const { secret } = c.req.valid('json');
    if (!(await isInstallLinkLive(getDb(), secret))) return c.json({ error: 'expired' }, 404);
    return c.json({ url: buildSlackInstallUrl(linkStateFor(secret)) });
  });

  route.post('/install-request', orgContext, requireConnectorAdmin, zValidator('json', requestBody), async (c) => {
    const caller = { orgId: c.get('orgId'), userId: c.get('userId') };
    const body = c.req.valid('json');
    const refused = await refuseSpaceTheCallerCannotManage({ ...caller, orgRole: c.get('orgRole') }, body.spaceId);
    if (refused) return c.json({ error: refused.error }, refused.status);
    const sent = await requestInstallByEmail(getDb(), caller, {
      adminEmail: body.adminEmail,
      workspaceName: body.workspaceName,
      spaceId: body.spaceId ?? null,
    });
    if (!sent.ok) return c.json({ error: sent.error }, sent.status);
    return c.json({ ok: true });
  });
}
