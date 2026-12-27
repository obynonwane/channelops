/** Which fields a draft uses and who lacks a value: GET /api/announcements/:id/fields. Needs DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { getDb } from '../database.js';
import { partnerCustomFields, partnerFieldDefinitions, partners, platformConnections } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import { signUpTestOrg, removeTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'job-1' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let other: TestOrg;

type Report = {
  total: number;
  fields: { name: string; source: string | null; fallback: string | null; missing: number; missingNames: string[] }[];
  samples: { label: string; values: Record<string, string | null> }[];
};

async function receiver(owner: TestOrg, conn: string, audience: string, name: string) {
  const db = getDb();
  const [partner] = await db
    .insert(partners)
    .values({ orgId: owner.orgId, spaceId: owner.spaceId, name })
    .returning({ id: partners.id });
  await upsertChannel(
    db,
    {
      orgId: owner.orgId,
      platformConnectionId: conn,
      platform: 'email',
      externalId: `${name.toLowerCase()}@x.test`,
      name,
      partnerId: partner!.id,
    },
    { audienceIds: [audience], spaceId: owner.spaceId, assignedBy: owner.userId },
  );
  return partner!.id;
}

async function definition(owner: TestOrg, slug: string) {
  const [row] = await getDb()
    .insert(partnerFieldDefinitions)
    .values({ spaceId: owner.spaceId, slug, label: slug })
    .returning({ id: partnerFieldDefinitions.id });
  return row!.id;
}

const draft = async (source: string, extra: Record<string, unknown> = {}) => {
  const res = await org.call('POST', '/api/announcements', { spaceId: org.spaceId, title: 'Hello', source, ...extra });
  const body = (await res.json()) as { announcement?: { id: string } };
  if (!body.announcement) throw new Error(JSON.stringify(body));
  return body.announcement.id;
};
const report = async (id: string) =>
  (await (await org.call('GET', `/api/announcements/${id}/fields`)).json()) as Report;

beforeAll(async () => {
  org = await signUpTestOrg('fields');
  other = await signUpTestOrg('fieldsother');
  const db = getDb();
  const connection = async (owner: TestOrg) =>
    (
      await db
        .insert(platformConnections)
        .values({ orgId: owner.orgId, platform: 'email', name: 'Mail', status: 'active', meta: {} })
        .returning({ id: platformConnections.id })
    )[0]!.id;
  const [conn, otherConn] = [await connection(org), await connection(other)];
  const audience = await testAudienceId(org.orgId, 'Everyone');
  const otherAudience = await testAudienceId(other.orgId, 'Everyone');
  const renewal = await definition(org, 'renewal_date');
  const otherRenewal = await definition(other, 'renewal_date');
  const ann = await receiver(org, conn, audience, 'Ann');
  await receiver(org, conn, audience, 'Bo');
  const stranger = await receiver(other, otherConn, otherAudience, 'Zed');
  await db.insert(partnerCustomFields).values({ partnerId: ann, fieldDefId: renewal, value: '5 Jan' });
  await db.insert(partnerCustomFields).values({ partnerId: stranger, fieldDefId: otherRenewal, value: 'never' });
}, 60_000);

afterAll(async () => {
  await removeTestOrg(other);
  await removeTestOrg(org);
});

describe('fields of a draft', () => {
  it('says nothing when the message has no fields', async () => {
    expect(await report(await draft('Plain text'))).toEqual({ total: 0, fields: [], samples: [] });
  });

  it('reports who lacks a saved field, using that Space only', async () => {
    const r = await report(await draft('Renew on {{renewal_date}}'));
    expect(r.total).toBe(2);
    expect(r.fields).toEqual([
      { name: 'renewal_date', source: 'receiver_field', fallback: null, missing: 1, missingNames: ['Bo'] },
    ]);
    expect(r.samples.map((s) => s.values.renewal_date).sort()).toEqual(['5 Jan', null]);
  });

  it('reports the fallback written in the message', async () => {
    const r = await report(await draft('Renew {{renewal_date|soon}}'));
    expect(r.fields[0]).toMatchObject({ fallback: 'soon' });
  });

  it('uses the stored source of a name: a value written on the message reaches everyone', async () => {
    const id = await draft('Hi {{offer}}', { mergeFields: { Offer: { source: 'message_value', value: '10% off' } } });
    const r = await report(id);
    expect(r.fields[0]).toMatchObject({ name: 'offer', source: 'message_value', missing: 0 });
    expect(r.samples.every((s) => s.values.offer === '10% off')).toBe(true);
  });

  it('a name nothing supplies is left as written and counted as nobody', async () => {
    const r = await report(await draft('Hi {{nickname}}'));
    expect(r.fields[0]).toMatchObject({ name: 'nickname', source: null, missing: 0 });
  });

  it('can be changed with a later edit and is refused when malformed', async () => {
    const id = await draft('Hi {{x}}');
    const ok = await org.call('PATCH', `/api/announcements/${id}`, {
      mergeFields: { x: { source: 'receiver_name' } },
    });
    expect(ok.status).toBe(200);
    expect((await report(id)).fields[0]).toMatchObject({ source: 'receiver_name' });
    const bad = await org.call('PATCH', `/api/announcements/${id}`, { mergeFields: { x: { source: 'nope' } } });
    expect(bad.status).toBe(400);
  });

  it("answers 404 for another organisation's announcement", async () => {
    const id = await draft('Hi {{renewal_date}}');
    const res = await other.call('GET', `/api/announcements/${id}/fields`);
    expect(res.status).toBe(404);
  });
});
