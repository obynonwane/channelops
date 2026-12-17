import {
  createPlatformConnection,
  getPlatformConnection,
  listConnectionsForPlatformAcrossOrgs,
} from '../repositories/platform-connections.js';
import { disconnectConnection } from './connection-disconnect.js';
import type { Db } from '../db/index.js';
import { decryptSecret, encryptSecret } from '../lib/secrets.js';

export async function connectViberBot(
  db: Db,
  opts: {
    orgId: string;
    botToken: string;
    botName: string;
  },
): Promise<{ connectionId: string; webhookRegistered: boolean }> {
  // Verify the bot token
  const accountRes = await fetch('https://chatapi.viber.com/pa/get_account_info', {
    method: 'POST',
    headers: {
      'X-Viber-Auth-Token': opts.botToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });

  const data = (await accountRes.json()) as Record<string, unknown>;
  if (data['status'] !== 0) {
    throw new Error(`Invalid Viber bot token: ${String(data['status_message'] ?? 'unknown error')}`);
  }

  const name = String(data['name'] ?? opts.botName);

  const connection = await createPlatformConnection(db, {
    orgId: opts.orgId,
    platform: 'viber',
    name,
    status: 'active',
    meta: {
      botName: name,
      token: encryptSecret(opts.botToken),
    },
  });

  // Register our webhook URL with Viber so inbound messages are routed to us
  const appUrl = process.env['APP_URL'] ?? '';
  let webhookRegistered = false;
  if (appUrl) {
    const webhookUrl = `${appUrl}/api/connectors/viber/webhook`;
    const webhookRes = await fetch('https://chatapi.viber.com/pa/set_webhook', {
      method: 'POST',
      headers: {
        'X-Viber-Auth-Token': opts.botToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url: webhookUrl,
        event_types: ['message', 'delivered', 'seen'],
        send_name: true,
        send_photo: false,
      }),
    });
    const webhookData = (await webhookRes.json()) as Record<string, unknown>;
    webhookRegistered = webhookData['status'] === 0;
  }

  return { connectionId: connection.id, webhookRegistered };
}

const UNREGISTER_TIMEOUT_MS = 10_000;

/** Tells Viber to stop calling us. An empty address removes the webhook. Returns false when Viber did not confirm. */
async function removeViberWebhook(botToken: string): Promise<boolean> {
  try {
    const res = await fetch('https://chatapi.viber.com/pa/set_webhook', {
      method: 'POST',
      headers: { 'X-Viber-Auth-Token': botToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: '' }),
      signal: AbortSignal.timeout(UNREGISTER_TIMEOUT_MS),
    });
    const data = (await res.json()) as Record<string, unknown>;
    return data['status'] === 0;
  } catch {
    return false;
  }
}

function readToken(meta: unknown): string {
  const stored = (meta as Record<string, unknown> | null)?.['token'];
  try {
    return typeof stored === 'string' && stored !== '' ? decryptSecret(stored) : '';
  } catch {
    return '';
  }
}

/** Viber keeps one webhook per bot, so another live connection on the same bot needs it. */
async function botSharedWithOthers(db: Db, connectionId: string, token: string): Promise<boolean> {
  const all = await listConnectionsForPlatformAcrossOrgs(db, 'viber');
  return all.some(
    (other) => other.id !== connectionId && other.status !== 'disconnected' && readToken(other.meta) === token,
  );
}

export type ViberDisconnect = {
  /** True or false when the webhook was tried; null when there was nothing to remove or it is kept for another connection. */
  webhookRemoved: boolean | null;
  keptForOthers?: boolean;
};

/**
 * Disconnects a Viber connection. The webhook is removed at Viber first, while the token is still stored, unless another
 * live connection uses the same bot. If Viber cannot be reached or refuses, the connection is still disconnected and the
 * caller is told the webhook may remain.
 */
export async function disconnectViberConnection(
  db: Db,
  orgId: string,
  connectionId: string,
): Promise<'not_found' | ViberDisconnect> {
  const connection = await getPlatformConnection(db, connectionId, orgId);
  if (!connection || connection.platform !== 'viber') return 'not_found';
  const token = readToken(connection.meta);
  const keptForOthers = token !== '' && (await botSharedWithOthers(db, connectionId, token));
  const webhookRemoved = token === '' || keptForOthers ? null : await removeViberWebhook(token);
  const result = await disconnectConnection(db, orgId, 'viber', connectionId);
  if (result === 'not_found') return 'not_found';
  return keptForOthers ? { webhookRemoved, keptForOthers } : { webhookRemoved };
}
