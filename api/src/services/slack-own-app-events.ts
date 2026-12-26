import type { Db } from '../db/index.js';
import { checkSlackSignature } from '../lib/slack-signature.js';
import { channelHealthQueue } from '../queues.js';
import { findChannelByExternalId, listChannelIdsForConnectionsAcrossOrgs } from '../repositories/channels.js';
import { getSlackConnectionAcrossOrgs, setConnectionsRevokedAcrossOrgs } from '../repositories/platform-connections.js';
import { ownAppKeys } from './slack-own-app.js';
import { handleSlackConfirm } from './slack-ack.js';

export type OwnAppEventResult =
  { status: 200; body: Record<string, unknown> } | { status: 400 | 403 | 404; body: { error: string } };

type Request = { connectionId: string; timestamp: string; signature: string; rawBody: string };

const REVOKING = ['app_uninstalled', 'tokens_revoked'];
const CHANNEL_GONE = ['channel_archive', 'group_archive', 'channel_deleted', 'group_deleted'];

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

async function checkNow(channelIds: string[]) {
  const stamp = Date.now();
  await Promise.all(
    channelIds.map((channelId) =>
      channelHealthQueue.add('check', { channelId }, { jobId: `health-event-${channelId}-${stamp}` }),
    ),
  );
}

function revokesThisBot(meta: unknown, event: Record<string, unknown>): boolean {
  if (event['type'] !== 'tokens_revoked') return true;
  const bots = object(event['tokens'])['bot'];
  const botUserId = object(meta)['botUserId'];
  return Array.isArray(bots) && typeof botUserId === 'string' && bots.includes(botUserId);
}

async function onLifecycle(db: Db, conn: { id: string; orgId: string; meta: unknown }, event: Record<string, unknown>) {
  const type = String(event['type'] ?? '');
  if (REVOKING.includes(type) && !revokesThisBot(conn.meta, event)) return;
  if (REVOKING.includes(type)) {
    await setConnectionsRevokedAcrossOrgs(db, [conn.id]);
    await checkNow((await listChannelIdsForConnectionsAcrossOrgs(db, [conn.id])).map((c) => c.id));
  } else if (CHANNEL_GONE.includes(type) && typeof event['channel'] === 'string') {
    const channel = await findChannelByExternalId(db, conn.orgId, 'slack', event['channel']);
    if (channel) await checkNow([channel.id]);
  }
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '');

function isHumanMessage(event: Record<string, unknown>): boolean {
  return (
    event['type'] === 'message' && !event['bot_id'] && str(event['channel']) !== '' && str(event['text']).trim() !== ''
  );
}

async function onMessage(db: Db, conn: { orgId: string }, event: Record<string, unknown>) {
  if (!isHumanMessage(event)) return;
  const channelId = str(event['channel']);
  const text = str(event['text']);
  const channel = await findChannelByExternalId(db, conn.orgId, 'slack', channelId);
  if (!channel?.monitor) return;
  const { ingestMessage } = await import('./monitoring.js');
  const user = str(event['user']);
  await ingestMessage(db, {
    orgId: conn.orgId,
    platform: 'slack',
    externalChannelId: channelId,
    externalMsgId: str(event['ts']),
    senderId: user,
    senderName: user,
    body: text,
  });
}

/**
 * An event for one customer's own Slack app. The app is found by the id in the address and its own signing secret is
 * checked before the body is read, so an event can only act on the app whose secret signed it.
 */
export async function handleOwnAppEvent(db: Db, req: Request): Promise<OwnAppEventResult> {
  const conn = await getSlackConnectionAcrossOrgs(db, req.connectionId);
  const keys = conn ? ownAppKeys(conn.meta) : null;
  if (!conn || !keys) return { status: 404, body: { error: 'Not found' } };
  const signature = checkSlackSignature(keys.signingSecret, req);
  if (signature === 'stale') return { status: 400, body: { error: 'Request too old' } };
  if (signature === 'bad') return { status: 403, body: { error: 'Invalid signature' } };

  return handleSigned(db, conn, req.rawBody);
}

async function handleSigned(
  db: Db,
  conn: { id: string; orgId: string; meta: unknown },
  rawBody: string,
): Promise<OwnAppEventResult> {
  let body: Record<string, unknown>;
  try {
    body = object(JSON.parse(rawBody));
  } catch {
    return { status: 400, body: { error: 'Not valid JSON' } };
  }
  if (body['type'] === 'url_verification') return { status: 200, body: { challenge: body['challenge'] } };
  if (body['type'] !== 'event_callback') return { status: 200, body: { ok: true } };

  const event = object(body['event']);
  try {
    await onLifecycle(db, conn, event);
    await onMessage(db, conn, event);
  } catch (err) {
    console.error('Slack app event could not be handled:', err instanceof Error ? err.message : 'unknown error');
  }
  return { status: 200, body: { ok: true } };
}

/** A button tap in a message sent by one customer's own Slack app, checked with that app's own signing secret. */
export async function handleOwnAppInteraction(db: Db, req: Request): Promise<OwnAppEventResult> {
  const conn = await getSlackConnectionAcrossOrgs(db, req.connectionId);
  const keys = conn ? ownAppKeys(conn.meta) : null;
  if (!conn || !keys) return { status: 404, body: { error: 'Not found' } };
  const signature = checkSlackSignature(keys.signingSecret, req);
  if (signature === 'stale') return { status: 400, body: { error: 'Request too old' } };
  if (signature === 'bad') return { status: 403, body: { error: 'Invalid signature' } };
  await handleSlackConfirm(db, new URLSearchParams(req.rawBody).get('payload'), conn.orgId);
  return { status: 200, body: { ok: true } };
}
