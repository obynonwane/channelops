import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, sql } from 'drizzle-orm';
import Stripe from 'stripe';
import { getDb } from '../database.js';
import { orgs } from '../db/index.js';
import { sendEmail } from '../services/mailer.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

function getStripe(): Stripe | null {
  const key = process.env['STRIPE_SECRET_KEY'];
  if (!key) return null;
  return new Stripe(key, { apiVersion: '2026-09-30.endive' });
}

const PLAN_PRICE_IDS: Record<string, string | undefined> = {
  starter: process.env['STRIPE_STARTER_PRICE_ID'],
  pro:     process.env['STRIPE_PRO_PRICE_ID'],
  growth:  process.env['STRIPE_GROWTH_PRICE_ID'],
  scale:   process.env['STRIPE_SCALE_PRICE_ID'],
};

// Annual price IDs (optional — fall back to monthly if not set)
const PLAN_PRICE_IDS_ANNUAL: Record<string, string | undefined> = {
  starter: process.env['STRIPE_STARTER_PRICE_ID_ANNUAL'],
  pro:     process.env['STRIPE_PRO_PRICE_ID_ANNUAL'],
  growth:  process.env['STRIPE_GROWTH_PRICE_ID_ANNUAL'],
  scale:   process.env['STRIPE_SCALE_PRICE_ID_ANNUAL'],
};

function buildPriceToPlan(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [plan, priceId] of Object.entries(PLAN_PRICE_IDS)) {
    if (priceId) map[priceId] = plan;
  }
  return map;
}

export const billingRoute = new Hono<HonoEnv>();

billingRoute.use(orgContext);

// ── GET /api/billing ─────────────────────────────────────────────────────────

billingRoute.get('/', async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { plan: true, stripeSubscriptionId: true, stripeSubscriptionStatus: true },
  });
  if (!org) return c.json({ error: 'Organisation not found' }, 404);

  const stripe = getStripe();
  if (!stripe || !org.stripeSubscriptionId) {
    return c.json({
      plan: org.plan,
      status: org.stripeSubscriptionStatus ?? 'active',
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      stripeConfigured: !!stripe,
    });
  }

  try {
    const sub = await stripe.subscriptions.retrieve(org.stripeSubscriptionId);
    // Use billing_cycle_anchor as a proxy for period end (Stripe v23 removed current_period_end)
    const periodEndTs = (sub as unknown as { billing_cycle_anchor: number }).billing_cycle_anchor;
    return c.json({
      plan: org.plan,
      status: sub.status,
      currentPeriodEnd: periodEndTs ? new Date(periodEndTs * 1000).toISOString() : null,
      cancelAtPeriodEnd: sub.cancel_at_period_end,
      stripeConfigured: true,
    });
  } catch {
    return c.json({
      plan: org.plan,
      status: org.stripeSubscriptionStatus ?? 'active',
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      stripeConfigured: true,
    });
  }
});

// ── POST /api/billing/checkout ───────────────────────────────────────────────

const checkoutSchema = z.object({
  plan: z.enum(['starter', 'pro', 'growth', 'scale']),
  period: z.enum(['monthly', 'annual']).default('monthly'),
});

billingRoute.post('/checkout', zValidator('json', checkoutSchema), async c => {
  const orgId = c.get('orgId');
  const { plan, period } = c.req.valid('json');
  const db = getDb();

  const stripe = getStripe();
  if (!stripe) return c.json({ url: null, error: 'Stripe is not configured' }, 503);

  // Use annual price ID if available and annual period requested
  const annualPriceId = period === 'annual' ? PLAN_PRICE_IDS_ANNUAL[plan] : undefined;
  const priceId = annualPriceId ?? PLAN_PRICE_IDS[plan];
  if (!priceId) return c.json({ url: null, error: `No Stripe price configured for plan: ${plan}` }, 400);

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { name: true, stripeCustomerId: true },
  });
  if (!org) return c.json({ error: 'Organisation not found' }, 404);

  let customerId = org.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({ name: org.name, metadata: { orgId } });
    customerId = customer.id;
    await db.update(orgs).set({ stripeCustomerId: customerId }).where(eq(orgs.id, orgId));
  }

  const appUrl = process.env['APP_URL'] ?? 'http://localhost:3000';
  const session = await stripe.checkout.sessions.create({
    customer: customerId,
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${appUrl}/settings/billing?checkout=success`,
    cancel_url: `${appUrl}/settings/billing?checkout=cancelled`,
    metadata: { orgId, plan },
  });

  return c.json({ url: session.url });
});

// ── POST /api/billing/portal ─────────────────────────────────────────────────

billingRoute.post('/portal', async c => {
  const orgId = c.get('orgId');
  const db = getDb();

  const stripe = getStripe();
  if (!stripe) return c.json({ url: null, error: 'Stripe is not configured' }, 503);

  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { stripeCustomerId: true },
  });
  if (!org?.stripeCustomerId) {
    return c.json({ url: null, error: 'No billing account found. Subscribe first.' }, 404);
  }

  const appUrl = process.env['APP_URL'] ?? 'http://localhost:3000';
  const session = await stripe.billingPortal.sessions.create({
    customer: org.stripeCustomerId,
    return_url: `${appUrl}/settings/billing`,
  });

  return c.json({ url: session.url });
});

// ── POST /webhooks/stripe (registered in index.ts as public) ─────────────────

export const stripeWebhookRoute = new Hono();

stripeWebhookRoute.post('/', async c => {
  const stripe = getStripe();
  if (!stripe) return c.json({ received: true }); // no-op if not configured

  const sig = c.req.header('stripe-signature');
  const secret = process.env['STRIPE_WEBHOOK_SECRET'];

  if (!secret) {
    // Reject unsigned events entirely — never process Stripe webhooks without signature verification.
    return c.json({ error: 'STRIPE_WEBHOOK_SECRET is not configured. Add it to the API environment.' }, 503);
  }

  let event: Stripe.Event;
  const rawBody = await c.req.text();
  try {
    if (!sig) return c.json({ error: 'Missing stripe-signature header' }, 400);
    event = stripe.webhooks.constructEvent(rawBody, sig, secret);
  } catch {
    return c.json({ error: 'Invalid signature' }, 400);
  }

  const db = getDb();
  const priceToPlan = buildPriceToPlan();

  if (event.type === 'customer.subscription.created' || event.type === 'customer.subscription.updated') {
    const sub = event.data.object as Stripe.Subscription;
    const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
    const priceId = sub.items.data[0]?.price?.id ?? '';
    const plan = priceToPlan[priceId] ?? 'starter';

    const periodEnd = (sub as unknown as { current_period_end?: number }).current_period_end;
    const renewsAt = periodEnd ? new Date(periodEnd * 1000) : undefined;

    const [org] = await db
      .update(orgs)
      .set({
        plan,
        stripeSubscriptionId: sub.id,
        stripeSubscriptionStatus: sub.status,
        ...(renewsAt !== undefined && { subscriptionRenewsAt: renewsAt }),
        // Clear read-only if subscription is now active
        ...(sub.status === 'active' && { readOnlyAt: null, paymentFailedAt: null, paymentFailureCount: 0 }),
      })
      .where(eq(orgs.stripeCustomerId, customerId))
      .returning({ id: orgs.id });

    if (!org) {
      // Try matching by metadata.orgId
      const orgId = sub.metadata?.['orgId'];
      if (orgId) {
        await db.update(orgs).set({ plan, stripeSubscriptionId: sub.id, stripeSubscriptionStatus: sub.status }).where(eq(orgs.id, orgId));
      }
    }
  } else if (event.type === 'customer.subscription.deleted') {
    const sub = event.data.object as Stripe.Subscription;
    const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
    await db.update(orgs).set({ plan: 'trial', stripeSubscriptionStatus: 'canceled' }).where(eq(orgs.stripeCustomerId, customerId));
  } else if (event.type === 'invoice.payment_failed') {
    // PRD §9.2: retry 3 times over 7 days; on 3rd failure switch to read-only
    const invoice = event.data.object as Stripe.Invoice;
    const customerId = typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id;
    if (!customerId) return c.json({ received: true });

    const appUrl = process.env['APP_URL'] ?? 'https://app.channelops.io';

    const [updated] = await db
      .update(orgs)
      .set({
        paymentFailedAt: new Date(),
        paymentFailureCount: sql`COALESCE(payment_failure_count, 0) + 1`,
        stripeSubscriptionStatus: 'past_due',
      })
      .where(eq(orgs.stripeCustomerId, customerId))
      .returning({ id: orgs.id, name: orgs.name, paymentFailureCount: orgs.paymentFailureCount });

    if (updated) {
      const failCount = updated.paymentFailureCount;
      const isReadOnly = failCount >= 3;

      if (isReadOnly) {
        // After 3 failures: switch to read-only mode
        await db
          .update(orgs)
          .set({ readOnlyAt: new Date() })
          .where(eq(orgs.id, updated.id));
      }

      // Email org owner
      const owner = await db.query.users.findFirst({
        where: eq(orgs.id, updated.id),
        columns: { email: true, name: true },
      });

      if (owner?.email) {
        const subject = isReadOnly
          ? `Action required — ${updated.name} sending paused due to payment failure`
          : `Payment failed for ${updated.name} (attempt ${failCount} of 3)`;

        const body = isReadOnly
          ? `Your payment has failed 3 times. Sending announcements has been paused.\n\nUpdate your payment method to restore access: ${appUrl}/settings/billing\n\nAll scheduled sends will fire automatically within 1 hour of payment clearing.`
          : `A payment for your ${updated.name} account has failed (attempt ${failCount} of 3).\n\nPlease update your payment method to avoid service interruption: ${appUrl}/settings/billing\n\nWe'll retry automatically over the next ${failCount === 1 ? '7 days' : 'few days'}.`;

        await sendEmail({ to: owner.email, subject, text: body }).catch(() => {});
      }
    }
  }

  return c.json({ received: true });
});
