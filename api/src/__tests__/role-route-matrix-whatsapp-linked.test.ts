/**
 * The role-by-route matrix for the linked-phone WhatsApp routes: linking, choosing groups and unlinking are org-level
 * and need `admin`. Reading the status is open to every member of the organisation and is checked in
 * `whatsapp-linked-routes.test.ts`. Requires a live DATABASE_URL and a Redis at REDIS_URL.
 */
import { vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  platformConnections,
  systemSettings,
  whatsappLinkedRiskAcceptances,
  whatsappLinkedSessions,
} from '../db/index.js';
import { createLinkedConnection } from '../repositories/whatsapp-linked.js';
import { roleMatrix } from './helpers/role-matrix.js';

vi.stubEnv('WHATSAPP_LINKED_ENABLED', 'true');

const BASE = '/api/connectors/whatsapp-linked';

roleMatrix({
  label: 'role-matrix-wal',
  title: 'role and route matrix: linked-phone WhatsApp',
  setup: async (org) => {
    await getDb()
      .insert(systemSettings)
      .values({ key: `wal_enabled_org_${org.orgId}`, value: 'true', description: 'test' });
  },
  cleanup: async (org) => {
    const db = getDb();
    await db.delete(systemSettings).where(eq(systemSettings.key, `wal_enabled_org_${org.orgId}`));
    await db.delete(whatsappLinkedRiskAcceptances).where(eq(whatsappLinkedRiskAcceptances.orgId, org.orgId));
    await db.delete(whatsappLinkedSessions).where(eq(whatsappLinkedSessions.orgId, org.orgId));
    await db.delete(platformConnections).where(eq(platformConnections.orgId, org.orgId));
  },
  fill: (m) => {
    const connection = () => createLinkedConnection(getDb(), { orgId: m.owner.orgId, name: 'Matrix' });
    m.add('POST whatsapp-linked/risk-acceptance', 'admin', true, async () => ({
      method: 'POST',
      path: `${BASE}/risk-acceptance`,
      body: { noticeVersion: '2027-01-03' },
    }));
    m.add('POST whatsapp-linked/pair', 'admin', false, async () => ({
      method: 'POST',
      path: `${BASE}/pair`,
      body: { acceptanceId: crypto.randomUUID(), method: 'qr' },
    }));
    m.add('GET whatsapp-linked/pair/:id', 'admin', true, async () => ({
      method: 'GET',
      path: `${BASE}/pair/${await connection()}`,
    }));
    m.add('GET whatsapp-linked/:id/targets', 'admin', true, async () => ({
      method: 'GET',
      path: `${BASE}/${await connection()}/targets`,
    }));
    m.add('POST whatsapp-linked/:id/targets', 'admin', false, async () => ({
      method: 'POST',
      path: `${BASE}/${await connection()}/targets`,
      body: { jids: ['120363000000000001@g.us'], env: 'test', audiences: ['Matrix'], spaceId: m.spaceA },
    }));
    m.add('DELETE whatsapp-linked/:id', 'admin', true, async () => ({
      method: 'DELETE',
      path: `${BASE}/${await connection()}`,
    }));
  },
});
