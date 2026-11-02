import { Hono } from 'hono';
import { getDb } from '../database.js';
import { orgContext } from '../middleware/org-context.js';
import { getEmailUsage, getEmailCap, EMAIL_OVERAGE_RATE_PER_THOUSAND_CENTS } from '../services/email-quota.js';
import type { HonoEnv } from '../hono-types.js';

export const emailUsageRoute = new Hono<HonoEnv>();

// GET /api/email-usage — current month sends, cap, and overage rate
emailUsageRoute.get('/', orgContext, async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  const [used, cap] = await Promise.all([
    getEmailUsage(db, orgId),
    getEmailCap(db, orgId),
  ]);

  return c.json({
    used,
    cap,
    remaining: Math.max(0, cap - used),
    overageRatePerThousandCents: EMAIL_OVERAGE_RATE_PER_THOUSAND_CENTS,
  });
});
