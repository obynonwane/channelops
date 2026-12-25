/**
 * A monitor may only point at the caller's own partner and alert channels.
 * Requires a live DATABASE_URL; the throwaway organisations are erased with purgeOrgAndAllData.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  baUser,
  baSession,
  users,
  orgs,
  spaces,
  partners,
  platformConnections,
  channels,
  channelSpaceAssignments,
} from '../db/index.js';
import { purgeOrgAndAllData } from '../repositories/admin/org-purge.js';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'crypto';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const suffix = Date.now();
let cookie = '';
let userId = '';
let ownOrgId = '';
let foreignOrgId = '';
const ids = { ownPartner: '', ownChannel: '', foreignPartner: '', foreignChannel: '' };

const post = (body: unknown) =>
  app.fetch(
    new Request('http://localhost/api/endpoint-monitors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'm', url: 'https://example.com/health', ...(body as object) }),
    }),
  );

async function seed(orgId: string, spaceId: string, label: string, assignedBy: string) {
  const db = getDb();
  const [partner] = await db
    .insert(partners)
    .values({ orgId, spaceId, name: `${label} partner` })
    .returning({ id: partners.id });
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId, platform: 'telegram', name: `${label} bot` })
    .returning({ id: platformConnections.id });
  const [channel] = await db
    .insert(channels)
    .values({
      orgId,
      platformConnectionId: conn!.id,
      platform: 'telegram',
      externalId: `${label}-${suffix}`,
      name: label,
    })
    .returning({ id: channels.id });
  await db.insert(channelSpaceAssignments).values({ channelId: channel!.id, spaceId, assignedBy });
  return { partner: partner!.id, channel: channel!.id };
}

beforeAll(async () => {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `vitest-mon-own-${suffix}@example.com`,
        password: 'Test!Password1234',
        name: 'Monitor Owner',
      }),
    }),
  );
  expect(res.status, 'sign-up').toBe(200);
  userId = ((await res.json()) as { user: { id: string } }).user.id;
  cookie = `better-auth.session_token=${(res.headers.get('set-cookie') ?? '').match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? ''}`;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, userId) });
  ownOrgId = appUser!.orgId!;
  const ownSpace = await db.query.spaces.findFirst({ where: eq(spaces.orgId, ownOrgId) });
  const own = await seed(ownOrgId, ownSpace!.id, 'own', userId);
  ids.ownPartner = own.partner;
  ids.ownChannel = own.channel;

  const [foreignOrg] = await db
    .insert(orgs)
    .values({ name: `Foreign ${suffix}`, slug: `monitor-foreign-${suffix}` })
    .returning({ id: orgs.id });
  foreignOrgId = foreignOrg!.id;
  const foreignUser = randomUUID();
  await db
    .insert(users)
    .values({ id: foreignUser, orgId: foreignOrgId, name: 'F', email: `foreign-${suffix}@example.com` });
  const [foreignSpace] = await db
    .insert(spaces)
    .values({ orgId: foreignOrgId, name: 'F', createdBy: foreignUser })
    .returning({ id: spaces.id });
  const foreign = await seed(foreignOrgId, foreignSpace!.id, 'foreign', foreignUser);
  ids.foreignPartner = foreign.partner;
  ids.foreignChannel = foreign.channel;
}, 60_000);

afterAll(async () => {
  const db = getDb();
  if (foreignOrgId) await purgeOrgAndAllData(db, foreignOrgId);
  if (ownOrgId) await purgeOrgAndAllData(db, ownOrgId);
  await db.delete(baSession).where(eq(baSession.userId, userId));
  await db.delete(baUser).where(eq(baUser.id, userId));
}, 120_000);

describe('POST /api/endpoint-monitors', () => {
  it('accepts the caller’s own partner and alert channels', async () => {
    const res = await post({ partnerId: ids.ownPartner, alertChannelIds: [ids.ownChannel] });
    expect(res.status).toBe(201);
    const { monitor } = (await res.json()) as { monitor: { partnerId: string; alertChannelIds: string[] } };
    expect(monitor).toMatchObject({ partnerId: ids.ownPartner, alertChannelIds: [ids.ownChannel] });
  });

  it('answers 404 for a partner that belongs to another organisation, or does not exist', async () => {
    expect((await post({ partnerId: ids.foreignPartner })).status).toBe(404);
    expect((await post({ partnerId: randomUUID() })).status).toBe(404);
  });

  it('answers 404 when any alert channel belongs to another organisation', async () => {
    expect((await post({ alertChannelIds: [ids.ownChannel, ids.foreignChannel] })).status).toBe(404);
    expect((await post({ alertChannelIds: [randomUUID()] })).status).toBe(404);
  });
});
