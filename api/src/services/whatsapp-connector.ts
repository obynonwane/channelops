/**
 * WhatsApp connector — Meta Cloud API (WhatsApp Business Platform).
 * Operators provide a phone number ID and permanent access token from
 * Meta Business Manager. No OAuth flow — credentials are pasted directly.
 */

import type { ChannelEnv } from '../types/index.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';

const META_API_BASE = 'https://graph.facebook.com/v19.0';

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
  },
): Promise<{ connectionId: string; channelId: string }> {
  // Verify credentials by fetching the phone number details from Meta.
  const verifyRes = await fetch(`${META_API_BASE}/${opts.phoneNumberId}?fields=display_phone_number,verified_name`, {
    headers: { Authorization: `Bearer ${opts.accessToken}` },
  });

  if (!verifyRes.ok) {
    const body = (await verifyRes.json()) as Record<string, unknown>;
    const msg = (body['error'] as Record<string, unknown> | undefined)?.['message'];
    throw new Error(`WhatsApp verification failed: ${String(msg ?? verifyRes.status)}`);
  }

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
