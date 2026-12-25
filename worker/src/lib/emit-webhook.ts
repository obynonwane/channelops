import { eq } from 'drizzle-orm';
import { createDb, outboundWebhooks, outboundWebhookDeliveries } from '../db/index.js';
import { webhookDeliveryQueue } from '../queues/index.js';

export type WebhookEvent = {
  event: string;
  orgId: string;
  spaceId: string;
  payload: unknown;
};

export async function emitWebhookEvent(event: WebhookEvent): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const timestamp = new Date().toISOString();

  const configs = await db.select().from(outboundWebhooks).where(eq(outboundWebhooks.orgId, event.orgId));

  const matched = configs.filter(
    (cfg) =>
      cfg.spaceId === event.spaceId && (cfg.events.length === 0 || (cfg.events as string[]).includes(event.event)),
  );

  for (const cfg of matched) {
    const fullPayload = { ...event, payload: event.payload, timestamp };

    const [delivery] = await db
      .insert(outboundWebhookDeliveries)
      .values({
        webhookId: cfg.id,
        orgId: event.orgId,
        eventType: event.event,
        payload: fullPayload as Record<string, unknown>,
        status: 'pending',
        attemptCount: 0,
      })
      .returning({ id: outboundWebhookDeliveries.id });

    if (delivery) {
      await webhookDeliveryQueue.add('deliver', { deliveryId: delivery.id }, { jobId: `${delivery.id}-attempt-1` });
    }
  }
}
