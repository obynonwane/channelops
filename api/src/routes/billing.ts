/**
 * Billing — simulated mode.
 *
 * No Stripe API calls are made. Checkout sessions are held in memory (30-min
 * TTL). Confirming a session writes subscription data to the DB exactly as the
 * real Stripe webhook would. The data model (stripeCustomerId,
 * stripeSubscriptionId, stripeSubscriptionStatus, plan, subscriptionRenewsAt)
 * is preserved so switching to real Stripe later only requires wiring up the
 * webhook handler and removing this simulator.
 */

import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, desc } from 'drizzle-orm';
import { randomBytes } from 'crypto';
import { getDb } from '../database.js';
import { orgs, billingTransactions, planConfigs, users } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';
import { sendEmail } from '../services/mailer.js';
import { planChangedEmail, planCancelledEmail } from '../services/email-templates.js';
import { getAppName, getLogoUrl } from '../db/lib/system-settings.js';

// ─── Plan catalogue ───────────────────────────────────────────────────────────

async function getPlanPrices(): Promise<Record<string, { monthly: number; annual: number }>> {
  const db = getDb();
  const rows = await db
    .select({
      plan: planConfigs.plan,
      monthly: planConfigs.monthlyPriceCents,
      annualMonths: planConfigs.annualDiscountMonths,
    })
    .from(planConfigs);
  const result: Record<string, { monthly: number; annual: number }> = {};
  for (const row of rows) {
    result[row.plan] = {
      monthly: row.monthly,
      annual: Math.round(row.monthly * row.annualMonths),
    };
  }
  return result;
}

// ─── In-memory checkout sessions (30-min TTL) ─────────────────────────────────

interface CheckoutSession {
  orgId: string;
  plan: string;
  period: 'monthly' | 'annual';
  expiresAt: number;
}

const pendingSessions = new Map<string, CheckoutSession>();

setInterval(() => {
  const now = Date.now();
  for (const [code, s] of pendingSessions) {
    if (now > s.expiresAt) pendingSessions.delete(code);
  }
}, 5 * 60_000);

function createCheckoutSession(orgId: string, plan: string, period: 'monthly' | 'annual'): string {
  const code = randomBytes(16).toString('hex');
  pendingSessions.set(code, { orgId, plan, period, expiresAt: Date.now() + 30 * 60_000 });
  return code;
}

// ─── Simulated ID generators ─────────────────────────────────────────────────

function simCustomerId(orgId: string): string {
  return `sim_cus_${orgId.replace(/-/g, '').slice(0, 12)}`;
}

function simSubscriptionId(): string {
  return `sim_sub_${Date.now()}_${randomBytes(4).toString('hex')}`;
}

// ─── Routes ──────────────────────────────────────────────────────────────────

export const billingRoute = new Hono<HonoEnv>();

billingRoute.use(orgContext);

// GET /api/billing — current subscription state
billingRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: {
      plan: true,
      stripeSubscriptionId: true,
      stripeSubscriptionStatus: true,
      stripeCustomerId: true,
      trialEndsAt: true,
      subscriptionRenewsAt: true,
    },
  });
  if (!org) return c.json({ error: 'Organisation not found' }, 404);

  const hasSubscription = !!org.stripeSubscriptionId;
  const renewsAt = org.subscriptionRenewsAt;
  const cancelAtPeriodEnd = org.stripeSubscriptionStatus === 'cancel_at_period_end';

  return c.json({
    plan: org.plan,
    status: org.stripeSubscriptionStatus ?? (hasSubscription ? 'active' : 'trialing'),
    currentPeriodEnd: renewsAt ? renewsAt.toISOString() : null,
    cancelAtPeriodEnd,
    simulated: true,
    trialEndsAt: org.trialEndsAt ? org.trialEndsAt.toISOString() : null,
  });
});

// POST /api/billing/checkout — create a pending session, return confirm URL
const checkoutSchema = z.object({
  plan: z.enum(['starter', 'pro', 'growth', 'scale']),
  period: z.enum(['monthly', 'annual']).default('monthly'),
});

billingRoute.post('/checkout', zValidator('json', checkoutSchema), async (c) => {
  const orgId = c.get('orgId');
  const { plan, period } = c.req.valid('json');

  const code = createCheckoutSession(orgId, plan, period);
  // WEB_APP_URL points to the Next.js frontend; APP_URL is the API itself
  const webUrl = process.env['WEB_APP_URL'] ?? process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000';

  return c.json({ url: `${webUrl}/checkout/confirm?session=${code}` });
});

// GET /api/billing/checkout/session/:code — validate a session for the confirm page
billingRoute.get('/checkout/session/:code', async (c) => {
  const code = c.req.param('code');
  const session = pendingSessions.get(code);
  if (!session || Date.now() > session.expiresAt) {
    return c.json({ error: 'Session expired or not found' }, 404);
  }
  const prices = await getPlanPrices();
  const planPrices = prices[session.plan] ?? { monthly: 0, annual: 0 };
  const price = session.period === 'annual' ? planPrices.annual : planPrices.monthly;
  return c.json({ plan: session.plan, period: session.period, amountCents: price });
});

// POST /api/billing/checkout/confirm — activate the simulated subscription
const confirmSchema = z.object({ code: z.string().min(1) });

billingRoute.post('/checkout/confirm', zValidator('json', confirmSchema), async (c) => {
  const orgId = c.get('orgId');
  const { code } = c.req.valid('json');
  const db = getDb();

  const session = pendingSessions.get(code);
  if (!session || Date.now() > session.expiresAt) {
    return c.json({ error: 'Checkout session expired. Please start again.' }, 400);
  }
  if (session.orgId !== orgId) {
    return c.json({ error: 'Session does not belong to this organisation' }, 403);
  }

  pendingSessions.delete(code);

  const { plan, period } = session;
  const prices = await getPlanPrices();
  const planPrices = prices[plan] ?? { monthly: 0, annual: 0 };
  const amountCents = period === 'annual' ? planPrices.annual : planPrices.monthly;

  // Subscription dates
  const periodStart = new Date();
  const periodEnd = new Date(periodStart);
  if (period === 'annual') {
    periodEnd.setFullYear(periodEnd.getFullYear() + 1);
  } else {
    periodEnd.setMonth(periodEnd.getMonth() + 1);
  }

  const customerId = simCustomerId(orgId);
  const subscriptionId = simSubscriptionId();

  await db
    .update(orgs)
    .set({
      plan,
      stripeCustomerId: customerId,
      stripeSubscriptionId: subscriptionId,
      stripeSubscriptionStatus: 'active',
      subscriptionRenewsAt: periodEnd,
    })
    .where(eq(orgs.id, orgId));

  await db.insert(billingTransactions).values({
    orgId,
    plan,
    period,
    amountCents,
    status: 'paid',
    simSubscriptionId: subscriptionId,
    periodStart,
    periodEnd,
  });

  // Notify org owner — non-blocking
  const webUrl = process.env['WEB_APP_URL'] ?? process.env['APP_URL'] ?? '';
  const owner = await db.query.users
    .findFirst({
      where: eq(users.orgId, orgId),
      columns: { email: true, name: true },
      orderBy: (u, { asc }) => [asc(u.createdAt)],
    })
    .catch(() => null);
  if (owner?.email) {
    Promise.all([getAppName(), getLogoUrl()])
      .then(([an, logo]) =>
        sendEmail({
          to: owner.email,
          subject: `You're now on the ${plan.charAt(0).toUpperCase() + plan.slice(1)} plan`,
          html: planChangedEmail({
            recipientName: owner.name,
            newPlan: plan,
            period,
            billingUrl: `${webUrl}/settings/billing`,
            appName: an,
            ...(logo && { logoUrl: logo }),
          }),
          text: `Hi ${owner.name},\n\nYour subscription to the ${plan} plan (${period}) is now active.`,
        }),
      )
      .catch((err) => console.error('[billing:confirm] email failed:', err));
  }

  return c.json({ success: true });
});

// POST /api/billing/cancel — cancel the current subscription
billingRoute.post('/cancel', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { stripeSubscriptionId: true, stripeSubscriptionStatus: true },
  });
  if (!org?.stripeSubscriptionId) {
    return c.json({ error: 'No active subscription to cancel' }, 400);
  }

  const orgRow = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { plan: true },
  });

  await db
    .update(orgs)
    .set({
      plan: 'trial',
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      stripeSubscriptionStatus: 'canceled',
      subscriptionRenewsAt: null,
    })
    .where(eq(orgs.id, orgId));

  // Notify org owner — non-blocking
  const webUrl = process.env['WEB_APP_URL'] ?? process.env['APP_URL'] ?? '';
  const cancelOwner = await db.query.users
    .findFirst({
      where: eq(users.orgId, orgId),
      columns: { email: true, name: true },
      orderBy: (u, { asc }) => [asc(u.createdAt)],
    })
    .catch(() => null);
  if (cancelOwner?.email) {
    Promise.all([getAppName(), getLogoUrl()])
      .then(([an, logo]) =>
        sendEmail({
          to: cancelOwner.email,
          subject: 'Your subscription has been cancelled',
          html: planCancelledEmail({
            recipientName: cancelOwner.name,
            planName: orgRow?.plan ?? 'paid',
            billingUrl: `${webUrl}/settings/billing`,
            appName: an,
            ...(logo && { logoUrl: logo }),
          }),
          text: `Hi ${cancelOwner.name},\n\nYour subscription has been cancelled. Your account has been moved back to the trial tier.`,
        }),
      )
      .catch((err) => console.error('[billing:cancel] email failed:', err));
  }

  return c.json({ success: true });
});

// POST /api/billing/portal — in sim mode, just redirect to billing settings
billingRoute.post('/portal', async (c) => {
  const webUrl = process.env['WEB_APP_URL'] ?? process.env['NEXT_PUBLIC_APP_URL'] ?? 'http://localhost:3000';
  return c.json({ url: `${webUrl}/settings/billing` });
});

// GET /api/billing/invoices — list simulated billing transactions
billingRoute.get('/invoices', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const rows = await db.query.billingTransactions.findMany({
    where: eq(billingTransactions.orgId, orgId),
    orderBy: [desc(billingTransactions.createdAt)],
    limit: 50,
  });

  return c.json({ invoices: rows });
});

// ── Stripe webhook stub (no-op in sim mode) ───────────────────────────────────

export const stripeWebhookRoute = new Hono();

stripeWebhookRoute.post('/', async (c) => {
  // Billing is simulated — the webhook endpoint is kept so the route binding
  // in app.ts stays valid. Real Stripe events are ignored here.
  return c.json({ received: true });
});
