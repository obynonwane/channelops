import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { audiences, platformConnections, spaces, spaceMembers } from '../db/index.js';
import { audiencesOfConnection, setConnectionAudiences } from '../repositories/connection-audiences.js';
import { ensureAudience, insertAudience, renameAudience } from '../repositories/audiences.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  getDispatchQueue: () => ({ add: vi.fn() }),
  getAnnouncementQueue: () => ({ add: vi.fn() }),
  getRedisConnection: () => ({}),
}));

let owner: TestOrg;
let spaceA: string;
let spaceB: string;
let connectionId: string;

const db = () => getDb();
const limitNames = async (spaceId?: string) =>
  (await audiencesOfConnection(db(), owner.orgId, connectionId, spaceId)).map((a) => a.name).sort();

beforeAll(async () => {
  owner = await signUpTestOrg('conn-limits');
  spaceA = owner.spaceId;
  const [b] = await db()
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Second', createdBy: owner.userId })
    .returning({ id: spaces.id });
  spaceB = b?.id ?? '';
  await db()
    .insert(spaceMembers)
    .values({ spaceId: spaceB, userId: owner.userId, role: 'space_admin', addedBy: owner.userId });
  const [conn] = await db()
    .insert(platformConnections)
    .values({ orgId: owner.orgId, platform: 'telegram', name: 'Bot' })
    .returning({ id: platformConnections.id });
  connectionId = conn?.id ?? '';
});

afterAll(async () => {
  await db().delete(platformConnections).where(eq(platformConnections.orgId, owner.orgId));
  await removeTestOrg(owner);
});

describe('a bot or app limit follows the audience name in every Space', () => {
  it('links every Space’s copy of a chosen name', async () => {
    const inA = await ensureAudience(db(), { orgId: owner.orgId, spaceId: spaceA }, 'Sales', owner.userId);
    await ensureAudience(db(), { orgId: owner.orgId, spaceId: spaceB }, 'sales', owner.userId);
    expect(await setConnectionAudiences(db(), owner.orgId, connectionId, [inA.id])).toBe(true);
    expect(await limitNames()).toEqual(['Sales', 'sales']);
    expect(await limitNames(spaceB)).toEqual(['sales']);
  });

  it('links a new copy of a limited name, here and in a new Space', async () => {
    const [c] = await db()
      .insert(spaces)
      .values({ orgId: owner.orgId, name: 'Third', createdBy: owner.userId })
      .returning({ id: spaces.id });
    await insertAudience(db(), { orgId: owner.orgId, spaceId: c?.id ?? '' }, 'SALES', owner.userId);
    expect(await limitNames()).toEqual(['SALES', 'Sales', 'sales']);
  });

  it('joins the limit of the new name when an audience is renamed, and keeps its own limit', async () => {
    const [d] = await db()
      .insert(spaces)
      .values({ orgId: owner.orgId, name: 'Fourth', createdBy: owner.userId })
      .returning({ id: spaces.id });
    const where = { orgId: owner.orgId, spaceId: d?.id ?? '' };
    const billing = await ensureAudience(db(), where, 'Billing', owner.userId);
    expect(await limitNames(where.spaceId)).toEqual([]);
    expect(await renameAudience(db(), owner.orgId, billing.id, 'sales')).toBe(true);
    expect(await limitNames(where.spaceId)).toEqual(['sales']);
  });

  it('drops only the deleted copy', async () => {
    const [copy] = await db().select().from(audiences).where(eq(audiences.spaceId, spaceB));
    await db()
      .delete(audiences)
      .where(eq(audiences.id, copy?.id ?? ''));
    expect(await limitNames(spaceB)).toEqual([]);
    expect(await limitNames(spaceA)).toEqual(['Sales']);
  });

  it('replaces only the names of the Space being edited, and clears with an empty list', async () => {
    const onlyInB = await ensureAudience(db(), { orgId: owner.orgId, spaceId: spaceB }, 'Ops', owner.userId);
    await setConnectionAudiences(db(), owner.orgId, connectionId, [onlyInB.id], spaceB);
    expect(await limitNames(spaceA)).toEqual(['Sales']);
    expect(await limitNames(spaceB)).toEqual(['Ops']);
    await setConnectionAudiences(db(), owner.orgId, connectionId, []);
    expect(await limitNames()).toEqual([]);
  });

  it('refuses an audience of another organisation', async () => {
    expect(
      await setConnectionAudiences(db(), owner.orgId, connectionId, ['00000000-0000-4000-8000-000000000000']),
    ).toBe(false);
  });
});
