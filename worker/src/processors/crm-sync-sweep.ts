/**
 * CRM sync sweep — runs every 6 hours.
 * Finds all active CRM connections and enqueues a crm-sync job for each.
 */

import { eq } from 'drizzle-orm';
import { createDb, crmConnections } from '../db/index.js';
import { crmSyncQueue } from '../queues/index.js';

export async function processCrmSyncSweep(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const active = await db.query.crmConnections.findMany({
    where: eq(crmConnections.status, 'connected'),
  });

  if (active.length === 0) return;

  for (const conn of active) {
    await crmSyncQueue.add('crm-sync', {
      orgId: conn.orgId,
      provider: conn.provider as 'hubspot' | 'salesforce' | 'pipedrive' | 'attio',
      connectionId: conn.id,
    });
  }

  console.log(`[crm-sync-sweep] enqueued ${active.length} sync job(s)`);
}
