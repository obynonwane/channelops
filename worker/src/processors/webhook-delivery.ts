/**
 * Outbound webhook delivery processor (§25.5).
 * Handles one delivery attempt; BullMQ manages the retry schedule.
 * Retry delays: immediate → 10 min → 1 hr → 6 hr (4 attempts total).
 */

import { createHmac } from 'crypto';
import { eq, and } from 'drizzle-orm';
import { createDb, outboundWebhookDeliveries, outboundWebhooks } from '../db/index.js';

export type WebhookDeliveryJob = {
  deliveryId: string;
};

const RETRY_DELAYS_MS = [
  0,              // attempt 1: immediate (already fired)
  10 * 60_000,    // attempt 2: 10 min
  60 * 60_000,    // attempt 3: 1 hr
  6 * 60 * 60_000,// attempt 4: 6 hr
];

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
    await db.update(outboundWebhookDeliveries)
      .set({ status: 'failed', error: 'Webhook config not found' })
      .where(eq(outboundWebhookDeliveries.id, deliveryId));
    return;
  }

  const body = JSON.stringify(delivery.payload);
  const timestamp = (delivery.payload as Record<string, unknown>)['timestamp'] as string ?? new Date().toISOString();
  const sig = createHmac('sha256', webhook.secret).update(body).digest('hex');

  const attemptCount = delivery.attemptCount + 1;
  const start = Date.now();

  let responseStatus: number | null = null;
  let responseMs: number | null = null;
  let error: string | null = null;
  let succeeded = false;

  try {
    const res = await fetch(webhook.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-ChannelOps-Event': delivery.eventType,
        'X-ChannelOps-Signature': `sha256=${sig}`,
        'X-ChannelOps-Timestamp': timestamp,
        'X-ChannelOps-Delivery': deliveryId,
      },
      body,
      signal: AbortSignal.timeout(10_000),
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
    await db.update(outboundWebhookDeliveries)
      .set({
        status: 'delivered',
        attemptCount,
        responseStatus,
        responseMs,
        error: null,
        deliveredAt: new Date(),
      })
      .where(eq(outboundWebhookDeliveries.id, deliveryId));

    await db.update(outboundWebhooks)
      .set({ lastTriggeredAt: new Date() })
      .where(eq(outboundWebhooks.id, webhook.id));
    return;
  }

  // Failure: schedule next retry or mark permanently failed
  const nextDelayMs = RETRY_DELAYS_MS[attemptCount]; // undefined if no more retries
  const hasRetry = nextDelayMs !== undefined;
  const nextAttemptAt = hasRetry ? new Date(Date.now() + nextDelayMs) : null;

  await db.update(outboundWebhookDeliveries)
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
      { delay: nextDelayMs, jobId: `${deliveryId}-attempt-${attemptCount + 1}` }
    );
  }
}
