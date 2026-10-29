import { createHmac } from 'crypto';
import { eq, and } from 'drizzle-orm';
import { createDb, outboundWebhooks } from '../db/index.js';

export type WebhookEvent = {
  event: string;
  orgId: string;
  spaceId?: string;
  payload: unknown;
};

export async function emitWebhookEvent(event: WebhookEvent): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const timestamp = new Date().toISOString();

  const configs = await db.select().from(outboundWebhooks).where(
    eq(outboundWebhooks.orgId, event.orgId)
  );

  const body = JSON.stringify({ ...event, timestamp });

  await Promise.allSettled(
    configs
      .filter(cfg => cfg.events.length === 0 || cfg.events.includes(event.event))
      .map(async cfg => {
        const sig = createHmac('sha256', cfg.secret).update(body).digest('hex');
        try {
          await fetch(cfg.url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-ChannelOps-Event': event.event,
              'X-ChannelOps-Signature': `sha256=${sig}`,
              'X-ChannelOps-Timestamp': timestamp,
            },
            body,
            signal: AbortSignal.timeout(5000),
          });
          await db.update(outboundWebhooks)
            .set({ lastTriggeredAt: new Date() })
            .where(eq(outboundWebhooks.id, cfg.id));
        } catch {
          // Fire-and-forget — don't let webhook failures break the main flow
        }
      })
  );
}
