/**
 * Segment alert sweep — runs every 15 minutes.
 * For each segment with alert_on_join=true, evaluates the segment rules
 * against current partners, compares against the stored membership, and
 * notifies the configured destination when new members join.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { createDb, partnerSegments, partnerSegmentMembers, partners, spaces } from '../db/index.js';
import { Resend } from 'resend';

type SegmentRule = {
  field: string;
  op: string;
  value: unknown;
};

type AlertDestination =
  | {
      type: 'email';
      email: string;
    }
  | {
      type: 'channel';
      channelId: string;
    };

async function evaluateSegment(
  db: ReturnType<typeof createDb>,
  segment: { id: string; spaceId: string; rules: unknown },
): Promise<string[]> {
  const rules = (segment.rules as SegmentRule[]) ?? [];

  // Segments are space-scoped but partners are org-scoped — look up the orgId via space
  const space = await db.query.spaces.findFirst({ where: eq(spaces.id, segment.spaceId) });
  if (!space) return [];

  const allPartners = await db
    .select({ id: partners.id, engagementStatus: partners.engagementStatus, name: partners.name, meta: partners.meta })
    .from(partners)
    .where(eq(partners.orgId, space.orgId));

  if (rules.length === 0) return allPartners.map((p) => p.id);

  // Filter by rules — supports engagement_status and name-based rules
  return allPartners
    .filter((p) =>
      rules.every((rule) => {
        if (rule.field === 'engagement_status') {
          if (rule.op === 'eq') return p.engagementStatus === rule.value;
          if (rule.op === 'neq') return p.engagementStatus !== rule.value;
        }
        if (rule.field === 'name') {
          const pName = p.name.toLowerCase();
          const v = String(rule.value ?? '').toLowerCase();
          if (rule.op === 'contains') return pName.includes(v);
          if (rule.op === 'eq') return pName === v;
        }
        // ack_rate_60d, tag, custom_field require subqueries — exclude rather than silently pass
        console.warn(`[segment-alert] unsupported filter field "${rule.field}" — partner excluded from alert`);
        return false;
      }),
    )
    .map((p) => p.id);
}

async function sendAlert(
  destination: AlertDestination,
  segment: { name: string },
  newPartnerIds: string[],
): Promise<void> {
  if (destination.type !== 'email') {
    console.error(
      `[segment-alert] non-email alert destination type "${destination.type}" is not yet implemented — alert NOT sent for segment="${segment.name}"`,
    );
    return;
  }

  const resendKey = process.env['RESEND_API_KEY'];
  if (!resendKey) {
    console.warn('[segment-alert] RESEND_API_KEY not set — skipping email alert');
    return;
  }

  const resend = new Resend(resendKey);
  const from = process.env['EMAIL_FROM'] ?? 'noreply@channelops.io';

  await resend.emails.send({
    from,
    to: destination.email,
    subject: `[ChannelOps] New partner${newPartnerIds.length > 1 ? 's' : ''} joined segment "${segment.name}"`,
    html: `
      <p>${newPartnerIds.length} new partner${newPartnerIds.length > 1 ? 's have' : ' has'} joined the segment <strong>${segment.name}</strong>.</p>
      <p>Log in to ChannelOps to view the updated segment membership.</p>
    `,
  });
}

export async function processSegmentAlerts(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);

  // Fetch all segments with alerting enabled
  const alertSegments = await db.select().from(partnerSegments).where(eq(partnerSegments.alertOnJoin, true));

  if (alertSegments.length === 0) return;

  for (const segment of alertSegments) {
    if (!segment.alertDestination) continue;

    try {
      // Evaluate current membership from rules
      const currentMemberIds = await evaluateSegment(db, segment);

      // Load stored membership
      const storedMembers = await db
        .select({ partnerId: partnerSegmentMembers.partnerId })
        .from(partnerSegmentMembers)
        .where(eq(partnerSegmentMembers.segmentId, segment.id));

      const storedSet = new Set(storedMembers.map((m) => m.partnerId));
      const currentSet = new Set(currentMemberIds);

      // Detect new joiners
      const newJoiners = currentMemberIds.filter((id) => !storedSet.has(id));
      // Detect leavers (for cleanup)
      const leavers = [...storedSet].filter((id) => !currentSet.has(id));

      // Remove leavers from membership table
      if (leavers.length > 0) {
        await db
          .delete(partnerSegmentMembers)
          .where(
            and(eq(partnerSegmentMembers.segmentId, segment.id), inArray(partnerSegmentMembers.partnerId, leavers)),
          );
      }

      // Insert new joiners
      if (newJoiners.length > 0) {
        await db
          .insert(partnerSegmentMembers)
          .values(newJoiners.map((partnerId) => ({ segmentId: segment.id, partnerId })))
          .onConflictDoNothing();

        // Send alert
        await sendAlert(segment.alertDestination as AlertDestination, segment, newJoiners);
        console.log(`[segment-alert] segment="${segment.name}" notified ${newJoiners.length} new member(s)`);
      }
    } catch (err) {
      console.error(`[segment-alert] segment="${segment.name}" error:`, err);
    }
  }

  console.log(`[segment-alert] sweep complete — processed ${alertSegments.length} alert segment(s)`);
}
