/**
 * WhatsApp connector — Meta Cloud API (WhatsApp Business Platform).
 * Operators provide a phone number ID and permanent access token from
 * Meta Business Manager. No OAuth flow — credentials are pasted directly.
 */

import type { ChannelEnv } from '../types/index.js';
import {
  createPlatformConnection,
  getWhatsAppConnection,
  mergePlatformConnectionMeta,
} from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';
import { decryptSecret, encryptSecret } from '../lib/secrets.js';
import { graphApiBase, metaReason, readMetaError } from '../lib/whatsapp-graph.js';

/** The Business Account ID must be readable with the token and must own the number. */
export async function assertNumberBelongsToAccount(
  wabaId: string,
  phoneNumberId: string,
  token: string,
): Promise<void> {
  let url: string | undefined = `${graphApiBase()}/${wabaId}/phone_numbers?fields=id&limit=200`;
  for (let page = 0; url && page < 5; page++) {
    let res: Response;
    try {
      res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    } catch {
      throw new Error('WhatsApp could not be reached. Try again in a moment.');
    }
    if (!res.ok) {
      const { code, text } = await readMetaError(res);
      console.warn(`WhatsApp account check failed: ${text}`);
      throw new Error(`The Business Account ID could not be read. ${metaReason(code, res.status)}`);
    }
    const body = (await res.json()) as { data?: Array<{ id?: unknown }>; paging?: { next?: string } };
    if (body.data?.some((n) => String(n.id) === phoneNumberId)) return;
    const next = body.paging?.next;
    url = next?.startsWith('https://graph.facebook.com/') ? next : undefined;
  }
  throw new Error('This phone number does not belong to that Business Account ID. Check both in Meta.');
}

/**
 * Verify the phone number ID is valid and accessible with the given token,
 * then store the connection and create a channel record.
 *
 * externalId on the channel = phoneNumberId (the WA Business number).
 * When broadcasting, each recipient is a separate channel record whose
 * externalId is the recipient's E.164 phone number.
 * The platformConnection holds the sending number's ID + encrypted token.
 */
export async function addWhatsAppNumber(
  db: Db,
  opts: {
    audienceIds: string[];
    spaceId: string;
    assignedBy: string;
    env?: ChannelEnv;
    orgId: string;
    phoneNumberId: string;
    accessToken: string;
    phoneNumber: string; // human-readable display number
    wabaId?: string | undefined;
    appSecret?: string | undefined;
  },
): Promise<{ connectionId: string; channelId: string }> {
  // Verify credentials by fetching the phone number details from Meta.
  const verifyRes = await fetch(`${graphApiBase()}/${opts.phoneNumberId}?fields=display_phone_number,verified_name`, {
    headers: { Authorization: `Bearer ${opts.accessToken}` },
  });

  if (!verifyRes.ok) {
    const { code, text } = await readMetaError(verifyRes);
    console.warn(`WhatsApp number check failed: ${text}`);
    throw new Error(`WhatsApp verification failed. ${metaReason(code, verifyRes.status)}`);
  }

  if (opts.wabaId) await assertNumberBelongsToAccount(opts.wabaId, opts.phoneNumberId, opts.accessToken);

  const info = (await verifyRes.json()) as Record<string, unknown>;
  const displayName = String(info['verified_name'] ?? opts.phoneNumber);

  const connection = await createPlatformConnection(db, {
    orgId: opts.orgId,
    platform: 'whatsapp',
    name: `${displayName} (${opts.phoneNumber})`,
    status: 'active',
    meta: {
      phoneNumberId: opts.phoneNumberId,
      phoneNumber: opts.phoneNumber,
      displayName,
      token: encryptSecret(opts.accessToken),
      ...(opts.wabaId ? { wabaId: opts.wabaId } : {}),
      ...(opts.appSecret ? { appSecret: encryptSecret(opts.appSecret) } : {}),
    },
  });

  // Create the "own number" channel — this represents the sending endpoint.
  const channel = await upsertChannel(
    db,
    {
      orgId: opts.orgId,
      platformConnectionId: connection.id,
      platform: 'whatsapp',
      externalId: opts.phoneNumberId,
      name: `${displayName} (${opts.phoneNumber})`,
      env: opts.env ?? 'live',
    },
    { audienceIds: opts.audienceIds, spaceId: opts.spaceId, assignedBy: opts.assignedBy },
  );

  return { connectionId: connection.id, channelId: channel.id };
}

/** Adds the Business Account ID, or a customer's own App Secret, to a connection made without them. */
export async function updateWhatsAppAccess(
  db: Db,
  opts: { orgId: string; connectionId: string; wabaId?: string | undefined; appSecret?: string | undefined },
): Promise<'updated' | 'not_found'> {
  const conn = await getWhatsAppConnection(db, opts.connectionId, opts.orgId);
  const meta = (conn?.meta ?? {}) as Record<string, string>;
  if (!conn || !meta['token']) return 'not_found';
  const patch: Record<string, string> = {};
  if (opts.wabaId) {
    await assertNumberBelongsToAccount(opts.wabaId, meta['phoneNumberId'] ?? '', decryptSecret(meta['token']));
    patch['wabaId'] = opts.wabaId;
  }
  if (opts.appSecret) patch['appSecret'] = encryptSecret(opts.appSecret);
  await mergePlatformConnectionMeta(db, conn.id, opts.orgId, patch);
  return 'updated';
}
