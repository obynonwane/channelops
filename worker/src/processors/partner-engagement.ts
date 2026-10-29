/**
 * Daily sweep: detect partners with no contact in 60+ days and flag them.
 * Sets engagement_status to 'at_risk' (60 days) or 'inactive' (90 days).
 * Also resets partners who have been contacted recently back to 'active'.
 */
import { and, eq, lt, gte, or, isNull, sql } from 'drizzle-orm';
import { createDb, partners, orgs } from '../db/index.js';

export async function processPartnerEngagement(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const now = new Date();
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
  const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  try {
    // Mark as 'inactive' (90+ days without contact)
    await db
      .update(partners)
      .set({ engagementStatus: 'inactive' })
      .where(
        and(
          or(
            isNull(partners.lastContactedAt),
            lt(partners.lastContactedAt, ninetyDaysAgo)
          ),
          sql`${partners.engagementStatus} != 'inactive'`
        )
      );

    // Mark as 'at_risk' (60–89 days without contact, not already inactive)
    await db
      .update(partners)
      .set({ engagementStatus: 'at_risk' })
      .where(
        and(
          lt(partners.lastContactedAt, sixtyDaysAgo),
          gte(partners.lastContactedAt, ninetyDaysAgo),
          sql`${partners.engagementStatus} = 'active'`
        )
      );

    // Reset to 'active' if recently contacted
    await db
      .update(partners)
      .set({ engagementStatus: 'active' })
      .where(
        and(
          gte(partners.lastContactedAt, thirtyDaysAgo),
          sql`${partners.engagementStatus} != 'active'`
        )
      );

    console.log('[partner-engagement] sweep complete');
  } catch (err) {
    console.error('[partner-engagement] sweep failed:', err);
    throw err;
  }
}
