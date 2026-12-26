/**
 * The mappings of a monitor come with the name of each partner, so a page need not ask for them one by one.
 * Requires a live DATABASE_URL; the throwaway organisation is removed in afterAll.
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

let org: TestOrg;
let monitorId = '';

beforeAll(async () => {
  org = await signUpTestOrg('mapping-names');
  const [partner] = await getDb()
    .insert(partners)
    .values({ orgId: org.orgId, spaceId: org.spaceId, name: 'Named Partner Co' })
    .returning({ id: partners.id });
  const created = await org.call('POST', '/api/endpoint-monitors', { name: 'm', url: 'https://example.com/health' });
  monitorId = ((await created.json()) as { monitor: { id: string } }).monitor.id;
  await org.call('POST', `/api/monitors/${monitorId}/partner-mappings`, {
    arrayPath: 'services',
    idField: 'id',
    fieldValue: 'a',
    partnerId: partner!.id,
  });
});

afterAll(async () => {
  if (monitorId) await getDb().delete(endpointMonitors).where(eq(endpointMonitors.id, monitorId));
  await removeTestOrg(org);
});

describe('GET /api/monitors/:id/partner-mappings', () => {
  it('names the partner of each mapping', async () => {
    const res = await org.call('GET', `/api/monitors/${monitorId}/partner-mappings`);
    const { mappings } = (await res.json()) as { mappings: { partnerName: string; fieldValue: string }[] };
    expect(mappings).toHaveLength(1);
    expect(mappings[0]).toMatchObject({ fieldValue: 'a', partnerName: 'Named Partner Co' });
  });
});
