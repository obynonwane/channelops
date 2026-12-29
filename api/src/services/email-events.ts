import type { Db, DbOrTx } from '../db/index.js';
import { getSystemSetting } from '../db/lib/system-settings.js';
import { listEmailChannelsByAddressAcrossOrgs } from '../repositories/channels.js';
import { soleOwner } from '../lib/sole-owner.js';
import { addBlockedIdentifier } from '../repositories/block-list.js';
import { countSoftBounces, recordEmailBounce } from '../repositories/email-bounces.js';
import type { EmailEvent } from './email-providers/provider.js';

const DAY_MS = 86_400_000;

async function softBounceLimit(): Promise<Limit> {
  const count = Number(await getSystemSetting('email_soft_bounce_count'));
  const days = Number(await getSystemSetting('email_soft_bounce_days'));
  return { count: Number.isFinite(count) && count > 0 ? count : 3, days: Number.isFinite(days) && days > 0 ? days : 7 };
}

/**
 * An event names only the address, so it counts only when exactly one organisation has an email channel for it.
 * An event id is applied once. A hard bounce or a complaint puts the address on that organisation's block list, and so
 * do enough soft bounces within the window set in the staff settings.
 */
export async function applyEmailEvent(db: Db, event: EmailEvent): Promise<void> {
  if (!event.address) return;
  const channel = soleOwner(await listEmailChannelsByAddressAcrossOrgs(db, event.address));
  if (!channel) return;
  const orgId = channel.orgId;

  const limit = await softBounceLimit();
  await db.transaction(async (tx) => {
    await applyToOrg(tx, { orgId, channelId: channel.id }, event, limit);
  });
}

type Limit = { count: number; days: number };

function bounceKind(event: EmailEvent): 'hard' | 'soft' | 'complaint' {
  if (event.type === 'complained') return 'complaint';
  return event.hard ? 'hard' : 'soft';
}

async function applyToOrg(
  db: DbOrTx,
  target: { orgId: string; channelId: string | undefined },
  event: EmailEvent,
  limit: Limit,
): Promise<void> {
  const { orgId } = target;
  const kind = bounceKind(event);
  const fresh = await recordEmailBounce(db, {
    orgId,
    ...(target.channelId && { channelId: target.channelId }),
    email: event.address,
    bounceType: kind,
    ...(event.type === 'bounced' && event.code && { bounceCode: event.code }),
    eventId: event.eventId,
    ...(event.domain && { fromDomain: event.domain }),
  });
  if (!fresh) return;

  const block = (reason: 'bounce' | 'complaint') =>
    addBlockedIdentifier(db, orgId, { identifier: event.address, platform: 'email', reason });
  if (kind === 'complaint') return void (await block('complaint'));
  if (kind === 'hard') return void (await block('bounce'));

  const since = new Date(Date.now() - limit.days * DAY_MS);
  if ((await countSoftBounces(db, orgId, event.address, since)) >= limit.count) await block('bounce');
}
