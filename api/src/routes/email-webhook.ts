/**
 * POST /webhooks/email/:provider: bounce, complaint and received-mail events from an email provider (one address for all).
 * No auth middleware: the provider's own signature is the check. 401 for a signature that does not match, 503 while the
 * provider has no signing secret, 404 for a provider that has no webhook.
 */

import { Hono } from 'hono';
import type { Context } from 'hono';
import { getDb } from '../database.js';
import { applyEmailEvent } from '../services/email-events.js';
import { takeInInboundEmail } from '../services/inbound-email.js';
import { getEmailProvider } from '../services/email-providers/registry.js';
import {
  InvalidPayloadError,
  InvalidSignatureError,
  NotConfiguredError,
  type EmailProvider,
} from '../services/email-providers/provider.js';

type Delivery = { rawBody: string; headers: Record<string, string> };

function providerFor(name: string): EmailProvider | null {
  try {
    const provider = getEmailProvider(name);
    return provider.events || provider.inbound ? provider : null;
  } catch {
    return null;
  }
}

/** Checks the signature once for each kind of event the provider sends, so a body for one kind is not refused by the other. */
async function readDelivery(provider: EmailProvider, delivery: Delivery) {
  return {
    events: (await provider.events?.parse(delivery)) ?? [],
    notices: (await provider.inbound?.parse(delivery)) ?? [],
  };
}

export async function handleEmailWebhook(c: Context, providerName: string): Promise<Response> {
  const provider = providerFor(providerName);
  if (!provider) return c.json({ error: 'Unknown email provider' }, 404);

  const delivery = { rawBody: await c.req.text(), headers: Object.fromEntries(c.req.raw.headers) };
  let read: Awaited<ReturnType<typeof readDelivery>>;
  try {
    read = await readDelivery(provider, delivery);
  } catch (err) {
    if (err instanceof NotConfiguredError) return c.json({ error: err.message }, 503);
    if (err instanceof InvalidSignatureError) return c.json({ error: err.message }, 401);
    if (err instanceof InvalidPayloadError) return c.json({ error: 'Invalid JSON body' }, 400);
    throw err;
  }

  const db = getDb();
  for (const event of read.events) await applyEmailEvent(db, event);
  try {
    for (const notice of read.notices) await takeInInboundEmail(db, provider, notice);
  } catch (err) {
    console.error(`[email-webhook] ${providerName} message not taken in:`, err instanceof Error ? err.message : err);
    return c.json({ error: 'Could not take the message in yet' }, 502);
  }
  return c.json({ ok: true });
}

export const emailWebhookRoute = new Hono();

emailWebhookRoute.post('/email/:provider', (c) => handleEmailWebhook(c, c.req.param('provider')));
