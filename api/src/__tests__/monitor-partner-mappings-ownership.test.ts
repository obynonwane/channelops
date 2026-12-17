/**
 * A monitor's partner mapping may only point at a partner of the caller's organisation.
 * Requires a live DATABASE_URL; the throwaway organisations are removed in afterAll.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { endpointMonitors, partners } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let own: TestOrg;
let foreign: TestOrg;
let monitorId = '';
const ids = { ownPartner: '', foreignPartner: '' };

const mapping = (partnerId: string) => ({ arrayPath: 'services', idField: 'id', fieldValue: 'a', partnerId });

async function seedPartner(org: TestOrg, name: string) {
  const [partner] = await getDb()
    .insert(partners)
    .values({ orgId: org.orgId, spaceId: org.spaceId, name })
    .returning({ id: partners.id });
  return partner!.id;
}

beforeAll(async () => {
  own = await signUpTestOrg('mapping-own');
  foreign = await signUpTestOrg('mapping-foreign');
  ids.ownPartner = await seedPartner(own, 'own partner');
  ids.foreignPartner = await seedPartner(foreign, 'foreign partner');
  const created = await own.call('POST', '/api/endpoint-monitors', { name: 'm', url: 'https://example.com/health' });
  monitorId = ((await created.json()) as { monitor: { id: string } }).monitor.id;
});

afterAll(async () => {
  const db = getDb();
  if (monitorId) await db.delete(endpointMonitors).where(eq(endpointMonitors.id, monitorId));
  await removeTestOrg(own);
  await removeTestOrg(foreign);
});

describe('monitor partner mappings and tenant isolation', () => {
  it('refuses a partner of another organisation when creating a mapping', async () => {
    const res = await own.call('POST', `/api/monitors/${monitorId}/partner-mappings`, mapping(ids.foreignPartner));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Partner not found' });
  });

  it('accepts a partner of the caller own organisation', async () => {
    const res = await own.call('POST', `/api/monitors/${monitorId}/partner-mappings`, mapping(ids.ownPartner));
    expect(res.status).toBe(201);
  });

  it('refuses to move an existing mapping to a partner of another organisation', async () => {
    const list = await own.call('GET', `/api/monitors/${monitorId}/partner-mappings`);
    const [existing] = ((await list.json()) as { mappings: { id: string }[] }).mappings;
    const res = await own.call('PATCH', `/api/monitors/${monitorId}/partner-mappings/${existing!.id}`, {
      partnerId: ids.foreignPartner,
    });
    expect(res.status).toBe(404);
    const after = await own.call('GET', `/api/monitors/${monitorId}/partner-mappings`);
    const [unchanged] = ((await after.json()) as { mappings: { partnerId: string }[] }).mappings;
    expect(unchanged!.partnerId).toBe(ids.ownPartner);
  });
});
