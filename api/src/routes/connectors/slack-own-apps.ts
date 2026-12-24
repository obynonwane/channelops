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
import { getPlatformConnection } from '../../repositories/platform-connections.js';
import { getUserById } from '../../repositories/users.js';
import {
  finishOwnAppInstall,
  ownAppBody,
  ownAppInstallUrl,
  ownAppKeys,
  saveOwnSlackApp,
} from '../../services/slack-own-app.js';
import { handleOwnAppEvent } from '../../services/slack-own-app-events.js';
import type { HonoEnv } from '../../hono-types.js';

export const slackAppsRoute = new Hono<HonoEnv>();

const idParam = z.object({ id: z.string().uuid() });
const integrations = (query: string) => `${webAppUrl('http://localhost:3000')}/settings/integrations?${query}`;

// Save the keys of a customer's own Slack app. They are encrypted and never returned.
slackAppsRoute.post('/', orgContext, requireConnectorAdmin, zValidator('json', ownAppBody), async (c) => {
  const saved = await saveOwnSlackApp(getDb(), c.get('orgId'), c.req.valid('json'));
  return c.json(saved, 201);
});

// Start the install of that app: Slack's approval page, with that app's own client id.
slackAppsRoute.get('/:id/install', orgContext, requireConnectorAdmin, zValidator('param', idParam), async (c) => {
  const { id } = c.req.valid('param');
  const conn = await getPlatformConnection(getDb(), id, c.get('orgId'));
  const keys = conn ? ownAppKeys(conn.meta) : null;
  if (!conn || !keys) return c.json({ error: 'We could not find that Slack app.' }, 404);
  return c.redirect(ownAppInstallUrl(id, keys, generateOAuthState(c.get('userId'))));
});

async function signedInAdmin(c: { req: { raw: Request } }, state: string) {
  const session = await getAuth().api.getSession({ headers: c.req.raw.headers });
  if (!session) return 'sign-in' as const;
  const db = getDb();
  if (!(await consumeOAuthState(db, state, session.user.id))) return 'state' as const;
  const user = await getUserById(db, session.user.id);
  return user && isOrgAdmin(user.orgRole) ? user : ('forbidden' as const);
}

// Slack sends the person back here after they approve that app.
slackAppsRoute.get('/:id/callback', zValidator('param', idParam), async (c) => {
  const { code, state, error } = c.req.query() as Record<string, string | undefined>;
  if (error) return c.redirect(integrations('error=slack_denied'));
  if (!code || !state) return c.redirect(integrations('error=slack_invalid'));
  const who = await signedInAdmin(c, state);
  if (typeof who === 'string') return c.redirect(integrations(`error=slack_${who === 'sign-in' ? 'nouser' : who}`));
  const { id } = c.req.valid('param');
  try {
    const done = await finishOwnAppInstall(getDb(), who.orgId, id, code);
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
