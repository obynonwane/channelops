import webpush from 'web-push';
import { getDb } from '../database.js';
import { pushSubscriptions } from '../db/index.js';
import { eq } from 'drizzle-orm';

let configured = false;
function ensureConfigured() {
  if (configured) return;
  const pub = process.env['VAPID_PUBLIC_KEY'];
  const priv = process.env['VAPID_PRIVATE_KEY'];
  const mail = process.env['VAPID_EMAIL'] ?? process.env['EMAIL_FROM'] ?? 'admin@channelops.io';
  if (!pub || !priv) return;
  webpush.setVapidDetails(`mailto:${mail}`, pub, priv);
  configured = true;
}

export async function sendPushToUser(userId: string, payload: { title: string; body: string; url?: string }) {
  ensureConfigured();
  if (!configured) return;
  const db = getDb();
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  const message = JSON.stringify(payload);
  const stale: string[] = [];
  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          message,
        );
      } catch (err: unknown) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) stale.push(sub.endpoint);
      }
    }),
  );
  // Remove expired subscriptions
  for (const endpoint of stale) {
    await db
      .delete(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, endpoint))
      .catch(() => {});
  }
}

export async function sendPushToOrg(orgId: string, payload: { title: string; body: string; url?: string }) {
  ensureConfigured();
  if (!configured) return;
  const db = getDb();
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.orgId, orgId));
  const message = JSON.stringify(payload);
  const stale: string[] = [];
  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          message,
        );
      } catch (err: unknown) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) stale.push(sub.endpoint);
      }
    }),
  );
  for (const endpoint of stale) {
    await db
      .delete(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, endpoint))
      .catch(() => {});
  }
}
