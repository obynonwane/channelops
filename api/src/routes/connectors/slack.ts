import { Hono } from 'hono';
import { audienceBodyFields, resolveAudienceChoice } from '../../services/audiences.js';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { checkSlackSignature } from '../../lib/slack-signature.js';
import { handleSlackConfirm } from '../../services/slack-ack.js';
import { findMonitoredChannelsAcrossOrgs } from '../../repositories/channels.js';
import { removeSlackChannel } from '../../services/slack-channel-remove.js';
import { onePerOrg } from '../../lib/sole-owner.js';
import { getUserById, getUserContact } from '../../repositories/users.js';
import { getDb } from '../../database.js';
import { getAuth } from '../../auth.js';
import { orgContext } from '../../middleware/org-context.js';
import {
  buildSlackInstallUrl,
  exchangeSlackCode,
  syncSlackChannels,
  listSlackChannelsPage,
  disconnectSlackConnection,
} from '../../services/slack-connector.js';
import { getPlatformConnectionsByOrg, getPlatformConnection } from '../../repositories/platform-connections.js';
import type { HonoEnv } from '../../hono-types.js';
import { webAppUrl } from '../../lib/web-url.js';
import { emailConfigured, sendEmail } from '../../services/mailer.js';
import { slackInstallRequestEmail } from '../../services/email-templates.js';
import { consumeOAuthState, generateOAuthState } from '../../lib/oauth-state.js';
import { decryptSecret } from '../../lib/secrets.js';
import { publicConnection } from '../../lib/public-connection.js';
import { pageQuery, searchQuery } from '../../lib/paging.js';
import { findAddedExternalIds } from '../../repositories/connection-channels.js';
import { externalIdsOfConnection, withChannelPreviews } from '../../services/connection-channels.js';
import { addConnectedChannelsRoute } from './connected-channels.js';
import { requireConnectorAdmin } from '../../middleware/space-access.js';
import { handleSlackLifecycleEvent } from '../../services/slack-events.js';
import { isOrgAdmin } from '../../lib/space-access.js';
import { installQuery, refuseSpaceTheCallerCannotManage, saveHomeSpace } from './home-space.js';

const MONITORING_SCOPES = ['channels:history', 'groups:history'];
const ACK_SCOPES = ['reactions:read'];
const UPLOAD_SCOPES = ['files:write', 'channels:join'];
const REAUTH_FEATURE_SCOPES: Record<string, string[]> = {
  monitoring: MONITORING_SCOPES,
  ack: ACK_SCOPES,
  uploads: UPLOAD_SCOPES,
};

const pickerQuery = pageQuery.extend({ q: searchQuery });

export const slackRoute = new Hono<HonoEnv>();

const WEB_URL = () => webAppUrl('http://localhost:3000');

// Start OAuth — redirect the browser to Slack.
slackRoute.get('/install', orgContext, requireConnectorAdmin, zValidator('query', installQuery), async (c) => {
  if (!process.env['SLACK_CLIENT_ID'] || !process.env['SLACK_CLIENT_SECRET']) {
    return c.json({ error: 'Slack OAuth not configured. Set SLACK_CLIENT_ID and SLACK_CLIENT_SECRET.' }, 503);
  }
  const userId = c.get('userId');
  const { spaceId } = c.req.valid('query');
  const refused = await refuseSpaceTheCallerCannotManage(
    { userId, orgId: c.get('orgId'), orgRole: c.get('orgRole') },
    spaceId,
  );
  if (refused) return c.json({ error: refused.error }, refused.status);
  const state = generateOAuthState(userId, spaceId);
  return c.redirect(buildSlackInstallUrl(state));
});

async function connectWorkspace(db: ReturnType<typeof getDb>, code: string, orgId: string, state: string) {
  const { connectionId, already } = await exchangeSlackCode(db, code, orgId);
  if (!already) await saveHomeSpace(db, orgId, connectionId, state);
  const seen = already ? '&already=1' : '';
  return `${WEB_URL()}/settings/integrations?connected=slack&id=${connectionId}${seen}`;
}

// Slack redirects here after auth.
slackRoute.get('/callback', async (c) => {
  const { code, state, error } = c.req.query() as Record<string, string | undefined>;

  if (error) return c.redirect(`${WEB_URL()}/settings/integrations?error=slack_denied`);
  if (!code || !state) return c.redirect(`${WEB_URL()}/settings/integrations?error=slack_invalid`);

  // Session is required to verify state.
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.redirect(`${WEB_URL()}/sign-in?redirect=/settings/integrations`);

  const db = getDb();
  if (!(await consumeOAuthState(db, state, session.user.id))) {
    return c.redirect(`${WEB_URL()}/settings/integrations?error=slack_state`);
  }

  const user = await getUserById(db, session.user.id);
  if (!user) return c.redirect(`${WEB_URL()}/settings/integrations?error=slack_nouser`);
  if (!isOrgAdmin(user.orgRole)) return c.redirect(`${WEB_URL()}/settings/integrations?error=slack_forbidden`);

  try {
    return c.redirect(await connectWorkspace(db, code, user.orgId, state));
  } catch (err) {
    console.error('[Slack OAuth] code exchange failed:', err);
    return c.redirect(`${WEB_URL()}/settings/integrations?error=slack_token`);
  }
});

// List connected Slack workspaces.
slackRoute.get('/connections', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const connections = await getPlatformConnectionsByOrg(db, orgId, 'slack');
  const result = await withChannelPreviews(db, orgId, connections.map(publicConnection));
  return c.json({ connections: result });
});

// Sync channels for a connection (call after install to populate channel list).
slackRoute.post('/connections/:id/sync', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const connectionId = c.req.param('id');
  const db = getDb();

  const connection = await getPlatformConnection(db, connectionId, orgId);
  if (!connection) return c.json({ error: 'Connection not found' }, 404);

  const meta = connection.meta as Record<string, string> | null;
  if (!meta?.['token']) return c.json({ error: 'No token on connection' }, 400);

  const known = await externalIdsOfConnection(db, orgId, connectionId);
  if (known.length === 0) return c.json({ imported: 0, skipped: 0 });
  const result = await syncSlackChannels(db, connectionId, orgId, meta['token'], { channelIds: known, join: false });
  return c.json(result);
});

// One page of the channels Slack lists for the workspace, for the selection UI. The cursor is Slack's own.
slackRoute.get('/connections/:id/channels', orgContext, zValidator('query', pickerQuery), async (c) => {
  const orgId = c.get('orgId');
  const connectionId = c.req.param('id');
  const { limit, cursor, q } = c.req.valid('query');
  const db = getDb();

  const connection = await getPlatformConnection(db, connectionId, orgId);
  if (!connection) return c.json({ error: 'Connection not found' }, 404);

  const meta = connection.meta as Record<string, string> | null;
  if (!meta?.['token']) return c.json({ error: 'No token on connection' }, 400);

  const page = await listSlackChannelsPage(decryptSecret(meta['token']), { limit, cursor, q });
  const added = new Set(
    await findAddedExternalIds(
      db,
      orgId,
      connectionId,
      page.channels.map((ch) => ch.id),
    ),
  );
  return c.json({
    channels: page.channels.map((ch) => ({ ...ch, added: added.has(ch.id) })),
    nextCursor: page.nextCursor,
  });
});

addConnectedChannelsRoute(slackRoute);

// Import specific selected channels.
slackRoute.post(
  '/connections/:id/channels',
  orgContext,
  zValidator('json', z.object({ channelIds: z.array(z.string().min(1)).min(1), ...audienceBodyFields })),
  async (c) => {
    const orgId = c.get('orgId');
    const connectionId = c.req.param('id');
    const { channelIds, ...picked } = c.req.valid('json');
    const db = getDb();

    const connection = await getPlatformConnection(db, connectionId, orgId);
    if (!connection) return c.json({ error: 'Connection not found' }, 404);

    const meta = connection.meta as Record<string, string> | null;
    if (!meta?.['token']) return c.json({ error: 'No token on connection' }, 400);

    const audience = await resolveAudienceChoice(db, orgId, c.get('userId'), picked);
    const result = await syncSlackChannels(db, connectionId, orgId, meta['token'], { channelIds, audience });
    return c.json(result);
  },
);

// Check which optional scopes the connection has vs. what features need.
slackRoute.get('/connections/:id/scope-check', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const connectionId = c.req.param('id');
  const db = getDb();

  const connection = await getPlatformConnection(db, connectionId, orgId);
  if (!connection) return c.json({ error: 'Connection not found' }, 404);

  const meta = (connection.meta ?? {}) as Record<string, unknown>;
  const granted = Array.isArray(meta['grantedScopes']) ? (meta['grantedScopes'] as string[]) : [];
  const grantedSet = new Set(granted);

  const hasMonitoring = MONITORING_SCOPES.every((s) => grantedSet.has(s));
  const hasAck = ACK_SCOPES.every((s) => grantedSet.has(s));
  const hasUploads = UPLOAD_SCOPES.every((s) => grantedSet.has(s));

  return c.json({ hasMonitoring, hasAck, hasUploads, grantedScopes: granted });
});

// Build a reauth URL requesting additional scopes.
slackRoute.get('/connections/:id/reauth', orgContext, requireConnectorAdmin, async (c) => {
  const orgId = c.get('orgId');
  const connectionId = c.req.param('id');
  const feature = c.req.query('feature'); // comma list of 'monitoring' | 'ack' | 'uploads'
  const db = getDb();

  const connection = await getPlatformConnection(db, connectionId, orgId);
  if (!connection) return c.json({ error: 'Connection not found' }, 404);

  const userId = c.get('userId');
  const state = generateOAuthState(userId);
  const meta = (connection.meta ?? {}) as Record<string, unknown>;
  const granted = Array.isArray(meta['grantedScopes']) ? (meta['grantedScopes'] as string[]) : [];
  const requested = (feature ?? 'monitoring').split(',').flatMap((f) => REAUTH_FEATURE_SCOPES[f] ?? []);
  const kept = [...MONITORING_SCOPES, ...ACK_SCOPES].filter((scope) => granted.includes(scope));
  const extraScopes = [...new Set([...kept, ...requested])];
  const url = buildSlackInstallUrl(state, extraScopes);

  return c.json({ url });
});

// Send an email to the workspace admin asking them to install the Slack app.
slackRoute.post(
  '/install-request',
  orgContext,
  requireConnectorAdmin,
  zValidator('json', z.object({ adminEmail: z.string().email(), workspaceName: z.string().optional() })),
  async (c) => {
    const orgId = c.get('orgId');
    const userId = c.get('userId');
    const { adminEmail, workspaceName } = c.req.valid('json');
    const db = getDb();

    const user = await getUserContact(db, orgId, userId);
    const senderName = (user as { name?: string } | undefined)?.name ?? user?.email ?? 'A team member';

    if (!emailConfigured()) return c.json({ error: 'Email not configured' }, 503);

    const state = generateOAuthState(userId);
    const installUrl = buildSlackInstallUrl(state);
    void orgId;

    await sendEmail({
      to: adminEmail,
      subject: `${senderName} wants to connect ChannelOps to ${workspaceName ?? 'your Slack workspace'}`,
      html: slackInstallRequestEmail({ senderName, workspaceName, installUrl }),
    }).catch(() => {
      /* non-fatal */
    });

    return c.json({ ok: true });
  },
);

async function ingestSlackMessageEvent(event: Record<string, unknown>): Promise<void> {
  if (String(event['type'] ?? '') !== 'message' || event['bot_id']) return;
  const channelId = String(event['channel'] ?? '');
  const text = String(event['text'] ?? '');
  if (!channelId || !text.trim()) return;

  const db = getDb();
  const userId = String(event['user'] ?? '');
  const { ingestMessage } = await import('../../services/monitoring.js');
  const owners = onePerOrg(await findMonitoredChannelsAcrossOrgs(db, 'slack', channelId));
  await Promise.allSettled(
    owners.map(async (chan) => {
      const conn = await getPlatformConnection(db, chan.platformConnectionId, chan.orgId);
      if (!conn || conn.status === 'disconnected') return;
      await ingestMessage(db, {
        orgId: conn.orgId,
        platform: 'slack',
        externalChannelId: channelId,
        externalMsgId: String(event['ts'] ?? ''),
        senderId: userId,
        senderName: userId,
        body: text,
      });
    }),
  );
}

// POST /events — Slack Events API (no auth — called by Slack directly).
slackRoute.post('/events', async (c) => {
  const signingSecret = process.env['SLACK_SIGNING_SECRET'];
  const rawBody = await c.req.text();

  if (!signingSecret) return c.json({ error: 'Slack events are not configured' }, 503);
  const signature = checkSlackSignature(signingSecret, {
    timestamp: c.req.header('x-slack-request-timestamp') ?? '',
    signature: c.req.header('x-slack-signature') ?? '',
    rawBody,
  });
  if (signature === 'stale') return c.json({ error: 'Request too old' }, 400);
  if (signature === 'bad') return c.json({ error: 'Invalid signature' }, 403);

  const body = JSON.parse(rawBody) as Record<string, unknown>;

  // URL verification challenge
  if (body['type'] === 'url_verification') {
    return c.json({ challenge: body['challenge'] });
  }

  if (body['type'] === 'event_callback') {
    const event = body['event'] as Record<string, unknown> | undefined;
    if (!event) return c.json({ ok: true });

    await ingestSlackMessageEvent(event);
    // Not awaited: Slack wants an answer within 3 seconds, and this never throws.
    void handleSlackLifecycleEvent(getDb(), body);
  }

  return c.json({ ok: true });
});

// POST /interactions: a tap on a button in a Slack message (no auth, called by Slack, signed).
slackRoute.post('/interactions', async (c) => {
  const signingSecret = process.env['SLACK_SIGNING_SECRET'];
  if (!signingSecret) return c.json({ error: 'Slack buttons are not configured' }, 503);
  const rawBody = await c.req.text();
  const signature = checkSlackSignature(signingSecret, {
    timestamp: c.req.header('x-slack-request-timestamp') ?? '',
    signature: c.req.header('x-slack-signature') ?? '',
    rawBody,
  });
  if (signature !== 'ok') return c.json({ error: 'Invalid signature' }, 401);

  await handleSlackConfirm(getDb(), new URLSearchParams(rawBody).get('payload'));
  return c.body(null, 200);
});

slackRoute.post(
  '/connections/:id/channels/:channelId/remove',
  orgContext,
  requireConnectorAdmin,
  zValidator('param', z.object({ id: z.string().uuid(), channelId: z.string().uuid() })),
  async (c) => {
    const { id, channelId } = c.req.valid('param');
    const result = await removeSlackChannel(getDb(), c.get('orgId'), id, channelId);
    if (result === 'not_found') return c.json({ error: 'Channel not found' }, 404);
    return c.json(result);
  },
);

slackRoute.delete('/connections/:id', orgContext, requireConnectorAdmin, async (c) => {
  const result = await disconnectSlackConnection(getDb(), c.get('orgId'), c.req.param('id') ?? '');
  if (result === 'not_found') return c.json({ error: 'Connection not found' }, 404);
  return c.json({ ok: true, ...result });
});
