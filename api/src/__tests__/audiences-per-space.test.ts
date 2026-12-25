import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq, and, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { audiences, channels, channelAudiences, channelSpaceAssignments, spaces, spaceMembers } from '../db/index.js';
import { signUpTestOrg, addTestMember, removeTestOrg, type TestOrg, type TestMember } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  getDispatchQueue: () => ({ add: vi.fn() }),
  getAnnouncementQueue: () => ({ add: vi.fn() }),
  getRedisConnection: () => ({}),
}));

type Row = { id: string; name: string; spaceId: string };

let owner: TestOrg;
let memberOfA: TestMember;
let spaceA: string;
let spaceB: string;

async function audienceNames(spaceId: string): Promise<string[]> {
  const rows = await getDb().select({ name: audiences.name }).from(audiences).where(eq(audiences.spaceId, spaceId));
  return rows.map((r) => r.name).sort();
}

beforeAll(async () => {
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'test-token');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ ok: true, result: { id: 1, username: 'TestBot' } }))),
  );
  owner = await signUpTestOrg('aud-space');
  spaceA = owner.spaceId;
  const db = getDb();
  const [b] = await db
    .insert(spaces)
    .values({ orgId: owner.orgId, name: 'Second', createdBy: owner.userId })
    .returning({ id: spaces.id });
  spaceB = b?.id ?? '';
  await db
    .insert(spaceMembers)
    .values({ spaceId: spaceB, userId: owner.userId, role: 'space_admin', addedBy: owner.userId });
  memberOfA = await addTestMember(owner, 'aud-space-member', 'space_operator');
});

afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await getDb().delete(channels).where(eq(channels.orgId, owner.orgId));
  await memberOfA.remove();
  await removeTestOrg(owner);
});

describe('audiences are kept per Space', () => {
  it('lets two Spaces share a name and refuses a repeat inside one Space', async () => {
    const a = await owner.call('POST', '/api/audiences', { name: 'Sales', spaceId: spaceA });
    const b = await owner.call('POST', '/api/audiences', { name: 'sales', spaceId: spaceB });
    const again = await owner.call('POST', '/api/audiences', { name: 'SALES', spaceId: spaceA });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(again.status).toBe(409);
    expect(await audienceNames(spaceA)).toEqual(['Sales']);
    expect(await audienceNames(spaceB)).toEqual(['sales']);
  });

  it('lists the audiences of the Space asked for, and answers 404 for a Space the person cannot see', async () => {
    const inA = (await (await owner.call('GET', `/api/audiences?spaceId=${spaceA}`)).json()) as { audiences: Row[] };
    expect(inA.audiences.map((x) => x.spaceId)).toEqual([spaceA]);
    const mine = (await (await memberOfA.call('GET', '/api/audiences')).json()) as { audiences: Row[] };
    expect(mine.audiences.every((x) => x.spaceId === spaceA)).toBe(true);
    const hidden = await memberOfA.call('GET', `/api/audiences?spaceId=${spaceB}`);
    expect(hidden.status).toBe(404);
  });

  it('adds a channel to the Space asked for, with that Space’s audience', async () => {
    const res = await owner.call('POST', '/api/connectors/telegram/channels', {
      chatId: `-100${Date.now()}`,
      chatName: 'Group B',
      env: 'live',
      audiences: ['Partners'],
      spaceId: spaceB,
    });
    expect(res.status).toBe(201);
    const { channel } = (await res.json()) as { channel: { id: string } };
    const db = getDb();
    const placed = await db
      .select({ spaceId: channelSpaceAssignments.spaceId })
      .from(channelSpaceAssignments)
      .where(eq(channelSpaceAssignments.channelId, channel.id));
    expect(placed.map((p) => p.spaceId)).toEqual([spaceB]);
    expect(await audienceNames(spaceB)).toContain('Partners');
    expect(await audienceNames(spaceA)).not.toContain('Partners');
  });

  it('puts a channel added without a Space into the only Space of a member of one Space', async () => {
    const res = await memberOfA.call('POST', '/api/connectors/telegram/channels', {
      chatId: `-100${Date.now() + 1}`,
      chatName: 'Group A',
      env: 'test',
      audiences: [],
    });
    expect(res.status).toBe(201);
    const { channel } = (await res.json()) as { channel: { id: string } };
    const placed = await getDb()
      .select({ spaceId: channelSpaceAssignments.spaceId })
      .from(channelSpaceAssignments)
      .where(eq(channelSpaceAssignments.channelId, channel.id));
    expect(placed.map((p) => p.spaceId)).toEqual([spaceA]);
  });

  it('changes only the audiences of the Space named when a channel sits in two Spaces', async () => {
    const chat = `-100${Date.now() + 2}`;
    const made = await owner.call('POST', '/api/connectors/telegram/channels', {
      chatId: chat,
      chatName: 'Both',
      env: 'live',
      audiences: ['Sales'],
      spaceId: spaceA,
    });
    const { channel } = (await made.json()) as { channel: { id: string } };
    const second = await owner.call('POST', `/api/channels/${channel.id}/assign`, {
      spaceId: spaceB,
      audiences: ['Sales'],
    });
    expect(second.status).toBe(201);
    const db = getDb();
    const idOf = async (name: string, spaceId: string) =>
      (
        await db.query.audiences.findFirst({
          where: and(eq(audiences.spaceId, spaceId), sql`lower(${audiences.name}) = ${name.toLowerCase()}`),
        })
      )?.id ?? '';
    const ops = await owner.call('POST', '/api/audiences', { name: 'Ops', spaceId: spaceA });
    const opsId = ((await ops.json()) as { audience: { id: string } }).audience.id;
    const res = await owner.call('PUT', `/api/channels/${channel.id}/audiences`, {
      spaceId: spaceA,
      audienceIds: [opsId],
    });
    expect(res.status).toBe(200);
    const links = await db
      .select({ audienceId: channelAudiences.audienceId })
      .from(channelAudiences)
      .where(eq(channelAudiences.channelId, channel.id));
    const ids = links.map((l) => l.audienceId).sort();
    expect(ids).toEqual([opsId, await idOf('Sales', spaceB)].sort());
  });

  it('refuses to attach an audience of another Space', async () => {
    const chat = `-100${Date.now() + 3}`;
    const made = await owner.call('POST', '/api/connectors/telegram/channels', {
      chatId: chat,
      chatName: 'Only A',
      env: 'live',
      audiences: ['Sales'],
      spaceId: spaceA,
    });
    const { channel } = (await made.json()) as { channel: { id: string } };
    const other = await getDb().query.audiences.findFirst({
      where: and(eq(audiences.spaceId, spaceB), eq(audiences.name, 'sales')),
    });
    const res = await owner.call('PUT', `/api/channels/${channel.id}/audiences`, {
      spaceId: spaceA,
      audienceIds: [other?.id ?? ''],
    });
    expect(res.status).toBe(404);
  });

  it('refuses to delete the only audience a channel has in that Space, even when it has others elsewhere', async () => {
    const db = getDb();
    const lone = await owner.call('POST', '/api/audiences', { name: 'Lone', spaceId: spaceA });
    const id = ((await lone.json()) as { audience: { id: string } }).audience.id;
    const made = await owner.call('POST', '/api/connectors/telegram/channels', {
      chatId: `-100${Date.now() + 4}`,
      chatName: 'Lone channel',
      env: 'live',
      audiences: ['Lone'],
      spaceId: spaceA,
    });
    expect(made.status).toBe(201);
    const res = await owner.call('DELETE', `/api/audiences/${id}`);
    expect(res.status).toBe(409);
    expect(await db.query.audiences.findFirst({ where: eq(audiences.id, id) })).toBeDefined();
  });

  it('does not move a channel that is in another Space when it is added again from this Space', async () => {
    const chatId = `-100${Date.now() + 5}`;
    const made = await owner.call('POST', '/api/connectors/telegram/channels', {
      chatId,
      chatName: 'Stays in A',
      env: 'live',
      audiences: ['Sales'],
      spaceId: spaceA,
    });
    const { channel } = (await made.json()) as { channel: { id: string } };
    const again = await owner.call('POST', '/api/connectors/telegram/channels', {
      chatId,
      chatName: 'Stays in A',
      env: 'live',
      audiences: ['Sales'],
      spaceId: spaceB,
    });
    expect(again.status).toBeGreaterThanOrEqual(400);
    const placed = await getDb()
      .select({ spaceId: channelSpaceAssignments.spaceId })
      .from(channelSpaceAssignments)
      .where(eq(channelSpaceAssignments.channelId, channel.id));
    expect(placed.map((p) => p.spaceId)).toEqual([spaceA]);
  });

  it('shares a live channel into a second Space only with an audience there', async () => {
    const made = await owner.call('POST', '/api/connectors/telegram/channels', {
      chatId: `-100${Date.now() + 6}`,
      chatName: 'Shared',
      env: 'live',
      audiences: ['Sales'],
      spaceId: spaceA,
    });
    const { channel } = (await made.json()) as { channel: { id: string } };
    const bare = await owner.call('POST', `/api/channels/${channel.id}/spaces`, { spaceId: spaceB });
    expect(bare.status).toBe(400);
    const named = await owner.call('POST', `/api/channels/${channel.id}/spaces`, {
      spaceId: spaceB,
      audiences: ['Sales'],
    });
    expect(named.status).toBe(201);
  });

  it('lists a channel with the audiences of the Spaces the person can see only', async () => {
    const res = await memberOfA.call('GET', '/api/channels');
    const { channels: rows } = (await res.json()) as { channels: { name: string; audiences: { id: string }[] }[] };
    const shared = rows.find((r) => r.name === 'Shared');
    expect(shared?.audiences.length).toBeGreaterThan(0);
    const visible = await getDb().select({ id: audiences.id }).from(audiences).where(eq(audiences.spaceId, spaceA));
    const ids = new Set(visible.map((a) => a.id));
    expect(shared?.audiences.every((a) => ids.has(a.id))).toBe(true);
  });

  it('keeps a person who cannot see a Space from renaming or deleting its audiences', async () => {
    const [other] = await getDb().select().from(audiences).where(eq(audiences.spaceId, spaceB)).limit(1);
    const rename = await memberOfA.call('PATCH', `/api/audiences/${other?.id}`, { name: 'Hijacked' });
    const remove = await memberOfA.call('DELETE', `/api/audiences/${other?.id}`);
    expect(rename.status).toBe(404);
    expect(remove.status).toBe(404);
    expect(await getDb().query.audiences.findFirst({ where: eq(audiences.id, other?.id ?? '') })).toBeDefined();
  });
});
