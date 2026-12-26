import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getAuth } from '../../auth.js';
import { getDb } from '../../database.js';
import { consumeOAuthState, generateOAuthState } from '../../lib/oauth-state.js';
import { isOrgAdmin } from '../../lib/space-access.js';
import { webAppUrl } from '../../lib/web-url.js';
import { requireConnectorAdmin } from '../../middleware/space-access.js';
import { orgContext } from '../../middleware/org-context.js';
import { installQuery, refuseSpaceTheCallerCannotManage, saveHomeSpace } from './home-space.js';
import { getPlatformConnection } from '../../repositories/platform-connections.js';
import { getUserById } from '../../repositories/users.js';
import {
  finishOwnAppInstall,
  ownAppBody,
  ownAppInstallUrl,
  ownAppKeys,
  ownAppSetup,
  saveOwnSlackApp,
} from '../../services/slack-own-app.js';
import { handleOwnAppEvent, handleOwnAppInteraction } from '../../services/slack-own-app-events.js';
import type { HonoEnv } from '../../hono-types.js';

export const slackAppsRoute = new Hono<HonoEnv>();

const idParam = z.object({ id: z.string().uuid() });
const integrations = (query: string) => `${webAppUrl('http://localhost:3000')}/settings/integrations?${query}`;

slackAppsRoute.post('/', orgContext, requireConnectorAdmin, zValidator('json', ownAppBody), async (c) => {
  const saved = await saveOwnSlackApp(getDb(), c.get('orgId'), c.req.valid('json'));
  return c.json(saved, 201);
});

slackAppsRoute.get('/:id/setup', orgContext, requireConnectorAdmin, zValidator('param', idParam), async (c) => {
  const setup = await ownAppSetup(getDb(), c.get('orgId'), c.req.valid('param').id);
  return setup ? c.json(setup) : c.json({ error: 'We could not find that Slack app.' }, 404);
});

slackAppsRoute.get(
  '/:id/install',
  orgContext,
  requireConnectorAdmin,
  zValidator('param', idParam),
  zValidator('query', installQuery),
  async (c) => {
    const { id } = c.req.valid('param');
    const { spaceId } = c.req.valid('query');
    const refused = await refuseSpaceTheCallerCannotManage(
      { userId: c.get('userId'), orgId: c.get('orgId'), orgRole: c.get('orgRole') },
      spaceId,
    );
    if (refused) return c.json({ error: refused.error }, refused.status);
    const conn = await getPlatformConnection(getDb(), id, c.get('orgId'));
    const keys = conn ? ownAppKeys(conn.meta) : null;
    if (!conn || !keys) return c.json({ error: 'We could not find that Slack app.' }, 404);
    return c.redirect(ownAppInstallUrl(id, keys, generateOAuthState(c.get('userId'), spaceId)));
  },
);

async function signedInAdmin(c: { req: { raw: Request } }, state: string) {
  const session = await getAuth().api.getSession({ headers: c.req.raw.headers });
  if (!session) return 'sign-in' as const;
  const db = getDb();
  if (!(await consumeOAuthState(db, state, session.user.id))) return 'state' as const;
  const user = await getUserById(db, session.user.id);
  return user && isOrgAdmin(user.orgRole) ? user : ('forbidden' as const);
}

slackAppsRoute.get('/:id/callback', zValidator('param', idParam), async (c) => {
  const { code, state, error } = c.req.query() as Record<string, string | undefined>;
  if (error) return c.redirect(integrations('error=slack_denied'));
  if (!code || !state) return c.redirect(integrations('error=slack_invalid'));
  const who = await signedInAdmin(c, state);
  if (typeof who === 'string') return c.redirect(integrations(`error=slack_${who === 'sign-in' ? 'nouser' : who}`));
  const { id } = c.req.valid('param');
  try {
    const db = getDb();
    const done = await finishOwnAppInstall(db, who.orgId, id, code);
    if (done) await saveHomeSpace(db, who.orgId, id, state);
    return c.redirect(integrations(done ? `connected=slack&id=${id}` : 'error=slack_token'));
  } catch (err) {
    console.error('[Slack app OAuth] code exchange failed:', err instanceof Error ? err.message : 'unknown error');
    return c.redirect(integrations('error=slack_token'));
  }
});

// Events of that app only: the address names the app, and its own signing secret is checked first. No sign-in: Slack calls this.
slackAppsRoute.post('/:id/events', zValidator('param', idParam), async (c) => {
  const result = await handleOwnAppEvent(getDb(), {
    connectionId: c.req.valid('param').id,
    timestamp: c.req.header('x-slack-request-timestamp') ?? '',
    signature: c.req.header('x-slack-signature') ?? '',
    rawBody: await c.req.text(),
  });
  return c.json(result.body, result.status);
});

// A tap on a button in a message of that app: signed with its own secret, no sign-in. Slack wants an empty 200.
slackAppsRoute.post('/:id/interactions', zValidator('param', idParam), async (c) => {
  const result = await handleOwnAppInteraction(getDb(), {
    connectionId: c.req.valid('param').id,
    timestamp: c.req.header('x-slack-request-timestamp') ?? '',
    signature: c.req.header('x-slack-signature') ?? '',
    rawBody: await c.req.text(),
  });
  return result.status === 200 ? c.body(null, 200) : c.json(result.body, result.status);
});
