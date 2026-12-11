import { Hono } from 'hono';
import { getDb } from '../database.js';
import { handleBillingWebhook, UnconfirmedPaymentError } from '../services/billing-webhook.js';
import { InvalidSignatureError } from '../services/payments/provider.js';
import { UnknownProviderError } from '../services/payments/registry.js';

export const billingWebhookRoute = new Hono();

// POST /webhooks/billing/:provider — the provider tells us about payments; the signature is checked on the raw body
billingWebhookRoute.post('/:provider', async (c) => {
  const rawBody = await c.req.text();
  const headers: Record<string, string> = {};
  c.req.raw.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  try {
    await handleBillingWebhook(getDb(), c.req.param('provider'), { rawBody, headers });
    return c.json({ ok: true });
  } catch (err) {
    if (err instanceof UnknownProviderError) return c.json({ error: 'Unknown provider' }, 404);
    if (err instanceof InvalidSignatureError) return c.json({ error: 'Invalid signature' }, 400);
    if (err instanceof UnconfirmedPaymentError) return c.json({ error: 'Not confirmed yet, try again' }, 503);
    throw err;
  }
});
