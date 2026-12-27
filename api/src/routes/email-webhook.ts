/**
 * POST /webhooks/email/:provider: bounce and complaint events from an email provider.
 * No auth middleware: the provider's own signature is the check. 401 for a signature that does not match, 503 while the
 * provider has no signing secret, 404 for a provider that has no webhook.
 */

import { Hono } from 'hono';
import type { Context } from 'hono';
import { getDb } from '../database.js';
import { applyEmailEvent } from '../services/email-events.js';
import { getEmailProvider } from '../services/email-providers/registry.js';
import {
  InvalidPayloadError,
  InvalidSignatureError,
  NotConfiguredError,
  type EmailEvent,
} from '../services/email-providers/provider.js';

export async function handleEmailWebhook(c: Context, providerName: string): Promise<Response> {
  let events: ((input: { rawBody: string; headers: Record<string, string> }) => EmailEvent[]) | undefined;
  try {
    events = getEmailProvider(providerName).events?.parse;
  } catch {
    events = undefined;
  }
  if (!events) return c.json({ error: 'Unknown email provider' }, 404);

  const rawBody = await c.req.text();
  let parsed: EmailEvent[];
  try {
    parsed = events({ rawBody, headers: Object.fromEntries(c.req.raw.headers) });
  } catch (err) {
    if (err instanceof NotConfiguredError) return c.json({ error: err.message }, 503);
    if (err instanceof InvalidSignatureError) return c.json({ error: err.message }, 401);
    if (err instanceof InvalidPayloadError) return c.json({ error: 'Invalid JSON body' }, 400);
    throw err;
  }

  const db = getDb();
  for (const event of parsed) await applyEmailEvent(db, event);
  return c.json({ ok: true });
}

export const emailWebhookRoute = new Hono();

emailWebhookRoute.post('/email/:provider', (c) => handleEmailWebhook(c, c.req.param('provider')));
