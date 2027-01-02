import crypto from 'node:crypto';
import type { Db } from '../db/index.js';
import { listWhatsAppConnectionsNamedAcrossOrgs } from '../repositories/platform-connections.js';
import { findChannelByExternalId } from '../repositories/channels.js';
import {
  extendWhatsappSession,
  listWaitingDeliveries,
  markDeliveryByMessageIdAcrossOrgs,
  updateTemplateStatusByMetaIdAcrossOrgs,
} from '../repositories/whatsapp.js';
import { ingestMessage } from './monitoring.js';
import { decryptSecret } from '../lib/secrets.js';
import { metaReason } from '../lib/whatsapp-graph.js';
import { channelDispatchQueue } from '../queues.js';

export type WebhookResult = { ok: true } | { ok: false; status: 400 | 401 | 503; error: string };

type Conn = Awaited<ReturnType<typeof listWhatsAppConnectionsNamedAcrossOrgs>>[number];
type Obj = Record<string, unknown>;

const WINDOW_MS = 24 * 60 * 60 * 1000;

const metaOf = (c: Conn): Record<string, string> => (c.meta ?? {}) as Record<string, string>;

function signatureOf(secret: string, body: string): string {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
}

function signatureMatches(secret: string, body: string, header: string): boolean {
  const given = Buffer.from(header);
  const expected = Buffer.from(signatureOf(secret, body));
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

function ownSecretOf(conn: Conn): string | null {
  const stored = metaOf(conn)['appSecret'];
  if (!stored) return null;
  try {
    return decryptSecret(stored);
  } catch {
    return null;
  }
}

function connectionFor(conns: Conn[], entryId: string, value: Obj): Conn | undefined {
  const metadata = value['metadata'] as Obj | undefined;
  const phoneNumberId = String(metadata?.['phone_number_id'] ?? value['phone_number_id'] ?? '');
  if (phoneNumberId) return conns.find((c) => metaOf(c)['phoneNumberId'] === phoneNumberId);
  return entryId ? conns.find((c) => metaOf(c)['wabaId'] === entryId) : undefined;
}

async function handleTemplateUpdate(db: Db, value: Obj, orgId: string | undefined): Promise<void> {
  const metaTemplateId = String(value['message_template_id'] ?? '');
  if (!metaTemplateId) return;
  const event = String(value['event'] ?? '');
  const reason = value['reason'] as string | undefined;
  const status = event === 'APPROVED' || event === 'REJECTED' || event === 'PAUSED' ? event : 'PENDING';
  await updateTemplateStatusByMetaIdAcrossOrgs(db, metaTemplateId, status, reason, orgId);
}

const errorCodeOf = (status: Obj): number | undefined => {
  const code = (status['errors'] as Obj[] | undefined)?.[0]?.['code'];
  return typeof code === 'number' ? code : undefined;
};

async function handleStatus(db: Db, orgId: string, status: Obj): Promise<void> {
  const messageId = String(status['id'] ?? '');
  const kind = String(status['status'] ?? '');
  if (!messageId) return;
  const at = new Date(Number(status['timestamp'] ?? 0) * 1000 || Date.now());
  if (kind === 'delivered' || kind === 'read') {
    await markDeliveryByMessageIdAcrossOrgs(db, messageId, { status: kind, at }, orgId);
  } else if (kind === 'failed') {
    const reason = metaReason(errorCodeOf(status));
    await markDeliveryByMessageIdAcrossOrgs(db, messageId, { status: 'failed', at, reason }, orgId);
  }
}

async function resumeWaiting(db: Db, channel: { id: string; orgId: string; env: string }, messageId: string) {
  const waiting = await listWaitingDeliveries(db, channel.orgId, channel.id);
  for (const [i, w] of waiting.entries()) {
    await channelDispatchQueue.add(
      'channel-dispatch',
      { announcementId: w.announcementId, channelId: channel.id, env: channel.env, manual: true, resume: 'waiting' },
      { delay: i * 1000, jobId: `wa-resume-${messageId}-${w.announcementId}` },
    );
  }
}

async function findPartnerChannel(db: Db, orgId: string, from: string) {
  return (
    (await findChannelByExternalId(db, orgId, 'whatsapp', from)) ??
    (await findChannelByExternalId(db, orgId, 'whatsapp', `+${from}`))
  );
}

async function handleInbound(db: Db, conn: Conn, msg: Obj): Promise<void> {
  const from = String(msg['from'] ?? '');
  const msgId = String(msg['id'] ?? '');
  if (!from) return;
  const channel = await findPartnerChannel(db, conn.orgId, from);
  if (channel) {
    await extendWhatsappSession(db, channel.id, new Date(Date.now() + WINDOW_MS));
    await resumeWaiting(db, channel, msgId);
  }
  const body = String((msg['text'] as Obj | undefined)?.['body'] ?? '');
  if (msg['type'] !== 'text' || !body) return;
  await ingestMessage(db, {
    orgId: conn.orgId,
    platform: 'whatsapp',
    externalChannelId: from,
    externalMsgId: msgId,
    senderId: from,
    body,
  });
}

async function handleMessagesChange(db: Db, conn: Conn, value: Obj): Promise<void> {
  for (const status of (value['statuses'] as Obj[] | undefined) ?? []) await handleStatus(db, conn.orgId, status);
  for (const msg of (value['messages'] as Obj[] | undefined) ?? []) await handleInbound(db, conn, msg);
}

const phoneNumberIdOf = (value: Obj | undefined): string =>
  String((value?.['metadata'] as Obj | undefined)?.['phone_number_id'] ?? value?.['phone_number_id'] ?? '');

function namesIn(payload: Obj): { phoneNumberIds: string[]; wabaIds: string[] } {
  const entries = (payload['entry'] as Obj[] | undefined) ?? [];
  const changes = entries.flatMap((e) => (e['changes'] as Obj[] | undefined) ?? []);
  const phoneNumberIds = changes.map((c) => phoneNumberIdOf(c['value'] as Obj | undefined));
  const wabaIds = entries.map((e) => String(e['id'] ?? ''));
  return {
    phoneNumberIds: [...new Set(phoneNumberIds.filter(Boolean))],
    wabaIds: [...new Set(wabaIds.filter(Boolean))],
  };
}

function parse(rawBody: string): Obj | null {
  try {
    const parsed: unknown = JSON.parse(rawBody);
    return parsed !== null && typeof parsed === 'object' ? (parsed as Obj) : null;
  } catch {
    return null;
  }
}

type Trust = { platformValid: boolean; validFor: (c: Conn) => boolean };

/** Which secrets make this signature valid. Null when no secret is set at all. */
function trustOf(conns: Conn[], rawBody: string, signature: string): Trust | null {
  const platformSecret = process.env['WHATSAPP_APP_SECRET'];
  const own = new Map<string, string>();
  for (const c of conns) {
    const secret = ownSecretOf(c);
    if (secret) own.set(c.id, secret);
  }
  if (!platformSecret && own.size === 0) return null;
  return {
    platformValid: !!platformSecret && signatureMatches(platformSecret, rawBody, signature),
    validFor: (c) => {
      const secret = own.get(c.id);
      return !!secret && signatureMatches(secret, rawBody, signature);
    },
  };
}

async function handleChange(db: Db, conns: Conn[], trust: Trust, entryId: string, change: Obj): Promise<void> {
  const value = change['value'] as Obj | undefined;
  if (!value) return;
  const conn = connectionFor(conns, entryId, value);
  if (!trust.platformValid && !(conn && trust.validFor(conn))) return;
  if (change['field'] === 'message_template_status_update') await handleTemplateUpdate(db, value, conn?.orgId);
  else if (conn) await handleMessagesChange(db, conn, value);
}

/**
 * Meta signs each delivery with the App Secret of the app that sends it. A connection may hold its own (a customer's
 * own Meta app); the platform secret covers the rest. The body is read before the signature is checked only to learn
 * which connections to look up, so only those secrets are decrypted. A change is acted on only when the signature is
 * valid for the connection it names, and it can touch only that connection's organisation.
 */
export async function handleWhatsAppWebhook(db: Db, rawBody: string, signature: string): Promise<WebhookResult> {
  const payload = parse(rawBody);
  if (!payload) return { ok: false, status: 400, error: 'Invalid payload' };

  const conns = await listWhatsAppConnectionsNamedAcrossOrgs(db, namesIn(payload));
  const trust = trustOf(conns, rawBody, signature);
  if (!trust) return { ok: false, status: 503, error: 'WhatsApp webhook is not configured' };
  if (!trust.platformValid && !conns.some(trust.validFor))
    return { ok: false, status: 401, error: 'Invalid signature' };

  for (const entry of (payload['entry'] as Obj[] | undefined) ?? []) {
    for (const change of (entry['changes'] as Obj[] | undefined) ?? []) {
      await handleChange(db, conns, trust, String(entry['id'] ?? ''), change);
    }
  }
  return { ok: true };
}
