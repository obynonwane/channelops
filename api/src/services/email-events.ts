import type { Db } from '../db/index.js';
import { listEmailChannelsByAddressAcrossOrgs } from '../repositories/channels.js';
import { soleOwner } from '../lib/sole-owner.js';
import { addBlockedIdentifier } from '../repositories/block-list.js';
import { recordEmailBounce } from '../repositories/email-bounces.js';
import type { EmailEvent } from './email-providers/provider.js';

/**
 * An event names only the address, so it counts only when exactly one organisation has an email channel for it.
 * A hard bounce or a complaint puts the address on that organisation's block list.
 */
export async function applyEmailEvent(db: Db, event: EmailEvent): Promise<void> {
  if (!event.address) return;
  const channel = soleOwner(await listEmailChannelsByAddressAcrossOrgs(db, event.address));
  if (!channel) return;
  const orgId = channel.orgId;

  if (event.type === 'complained') {
    await addBlockedIdentifier(db, orgId, { identifier: event.address, platform: 'email', reason: 'complaint' });
    return;
  }

  await recordEmailBounce(db, {
    orgId,
    ...(channel.id && { channelId: channel.id }),
    email: event.address,
    bounceType: event.hard ? 'hard' : 'soft',
    ...(event.code && { bounceCode: event.code }),
  });
  if (event.hard) {
    await addBlockedIdentifier(db, orgId, { identifier: event.address, platform: 'email', reason: 'bounce' });
  }
}
