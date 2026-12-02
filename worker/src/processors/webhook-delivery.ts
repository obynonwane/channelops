/**
 * Outbound webhook delivery processor (§25.5).
 * Handles one delivery attempt; BullMQ manages the retry schedule.
 * Retry delays: immediate → 10 min → 1 hr → 6 hr (4 attempts total).
 */

import { safeFetch } from '../lib/safe-fetch.js';
import { createHmac } from 'crypto';
import { eq, and } from 'drizzle-orm';
import { createDb, outboundWebhookDeliveries, outboundWebhooks, getSystemSetting } from '../db/index.js';

export type WebhookDeliveryJob = {
  deliveryId: string;
};

let cachedRetryDelays: number[] | null = null;

async function getRetryDelays(): Promise<number[]> {
  if (cachedRetryDelays) return cachedRetryDelays;
  const raw = await getSystemSetting('webhook_retry_delays_ms');
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.every((x) => typeof x === 'number')) {
      cachedRetryDelays = parsed as number[];
      return cachedRetryDelays;
    }
  } catch {
    /* fall through to default */
  }
  cachedRetryDelays = [0, 10 * 60_000, 60 * 60_000, 6 * 60 * 60_000];
  return cachedRetryDelays;
}

export async function processWebhookDelivery(data: WebhookDeliveryJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { deliveryId } = data;

  const delivery = await db.query.outboundWebhookDeliveries.findFirst({
    where: eq(outboundWebhookDeliveries.id, deliveryId),
  });
  if (!delivery || delivery.status === 'delivered') return;

  const webhook = await db.query.outboundWebhooks.findFirst({
    where: eq(outboundWebhooks.id, delivery.webhookId),
  });
  if (!webhook) {
    await db
      .update(outboundWebhookDeliveries)
      .set({ status: 'failed', error: 'Webhook config not found' })
      .where(eq(outboundWebhookDeliveries.id, deliveryId));
    return;
  }

  const body = JSON.stringify(delivery.payload);
  const timestamp = ((delivery.payload as Record<string, unknown>)['timestamp'] as string) ?? new Date().toISOString();
  const sig = createHmac('sha256', webhook.secret).update(body).digest('hex');

  const attemptCount = delivery.attemptCount + 1;
  const start = Date.now();

  let responseStatus: number | null = null;
  let responseMs: number | null = null;
  let error: string | null = null;
  let succeeded = false;

  try {
    const res = await safeFetch(webhook.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-ChannelOps-Event': delivery.eventType,
        'X-ChannelOps-Signature': `sha256=${sig}`,
        'X-ChannelOps-Timestamp': timestamp,
        'X-ChannelOps-Delivery': deliveryId,
      },
      body,
      timeoutMs: 10_000,
    });
    responseMs = Date.now() - start;
    responseStatus = res.status;
    succeeded = res.ok;
    if (!res.ok) error = `HTTP ${res.status}`;
  } catch (err) {
    responseMs = Date.now() - start;
    error = err instanceof Error ? err.message : String(err);
  }

  if (succeeded) {
    await db
      .update(outboundWebhookDeliveries)
      .set({
        status: 'delivered',
        attemptCount,
        responseStatus,
        responseMs,
        error: null,
        deliveredAt: new Date(),
      })
      .where(eq(outboundWebhookDeliveries.id, deliveryId));

    await db.update(outboundWebhooks).set({ lastTriggeredAt: new Date() }).where(eq(outboundWebhooks.id, webhook.id));
    return;
  }

  // Failure: schedule next retry or mark permanently failed
  const retryDelays = await getRetryDelays();
  const nextDelayMs = retryDelays[attemptCount]; // undefined if no more retries
  const hasRetry = nextDelayMs !== undefined;
  const nextAttemptAt = hasRetry ? new Date(Date.now() + nextDelayMs) : null;

  await db
    .update(outboundWebhookDeliveries)
    .set({
      status: hasRetry ? 'retrying' : 'failed',
      attemptCount,
      responseStatus: responseStatus ?? undefined,
      responseMs: responseMs ?? undefined,
      error,
      nextAttemptAt,
    })
    .where(eq(outboundWebhookDeliveries.id, deliveryId));

  if (hasRetry) {
    // Re-enqueue with delay — import lazily to avoid circular dep
    const { webhookDeliveryQueue } = await import('../queues/index.js');
    await webhookDeliveryQueue.add(
      'deliver',
      { deliveryId },
      { delay: nextDelayMs, jobId: `${deliveryId}-attempt-${attemptCount + 1}` },
    );
  }
}
