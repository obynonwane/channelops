/** Audiences: creating, renaming, deleting, and which channels belong to them. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channels, platformConnections } from '../db/index.js';
import { upsertChannel } from '../repositories/channels.js';
import {
  signUpTestOrg,
  removeTestOrg,
  addTestMember,
  testAudienceId,
  type TestOrg,
  type TestMember,
} from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
let operator: TestMember;
let viewer: TestMember;
let connectionId: string;
let otherConnectionId: string;

type Audience = { id: string; name: string; channelCount: number };
type Listed = { id: string; name: string; audiences: { id: string; name: string }[] };

const listAudiences = async (who: { call: TestOrg['call'] } = org) =>
  ((await (await who.call('GET', '/api/audiences')).json()) as { audiences: Audience[] }).audiences;
const create = async (name: string, who: { call: TestOrg['call'] } = org) =>
  who.call('POST', '/api/audiences', { name });
const listChannels = async () =>
  ((await (await org.call('GET', '/api/channels')).json()) as { channels: Listed[] }).channels;

async function newChannel(orgId: string, connId: string, externalId: string, audienceIds?: string[]) {
  const row = await upsertChannel(
    getDb(),
    { orgId, platformConnectionId: connId, platform: 'slack', externalId, name: externalId },
    audienceIds ? { audienceIds } : undefined,
  );
  return row.id;
}

beforeAll(async () => {
  org = await signUpTestOrg('aud');
  other = await signUpTestOrg('audother');
  operator = await addTestMember(org, 'audop', 'space_operator');
  viewer = await addTestMember(org, 'audview', 'space_viewer');
  const db = getDb();
  const [c1] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  connectionId = c1!.id;
  const [c2] = await db
    .insert(platformConnections)
    .values({ orgId: other.orgId, platform: 'slack', name: 'Other', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  otherConnectionId = c2!.id;
}, 60_000);

afterAll(async () => {
  await viewer.remove();
  await operator.remove();
  await removeTestOrg(other);
  await removeTestOrg(org);
});

describe('creating and listing audiences', () => {
  it('creates an audience and lists it with its channel count', async () => {
    const res = await create('Validators');
    expect(res.status).toBe(201);
    expect(((await res.json()) as { audience: { name: string } }).audience.name).toBe('Validators');
    expect((await listAudiences()).find((a) => a.name === 'Validators')?.channelCount).toBe(0);
  });

  it('refuses the same name again, ignoring case and spaces', async () => {
    const res = await create('  validators ');
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe('You already have an audience with that name.');
  });

  it('refuses an empty or very long name', async () => {
    expect((await create('   ')).status).toBe(400);
    expect((await create('x'.repeat(61))).status).toBe(400);
  });

  it('never shows one organisation the audiences of another', async () => {
    await create('Exchanges', other);
    expect((await listAudiences()).map((a) => a.name)).not.toContain('Exchanges');
    expect((await listAudiences(other)).map((a) => a.name)).toEqual(['Exchanges']);
  });

  it('lets an operator create one and a viewer only look', async () => {
    expect((await create('RPC', operator)).status).toBe(201);
    expect((await create('Nope', viewer)).status).toBe(403);
    expect((await listAudiences(viewer)).map((a) => a.name)).toContain('RPC');
  });

  it('renames, and refuses a name that is taken', async () => {
    const rpc = (await listAudiences()).find((a) => a.name === 'RPC')!;
    expect((await org.call('PATCH', `/api/audiences/${rpc.id}`, { name: 'RPC providers' })).status).toBe(200);
    expect((await listAudiences()).map((a) => a.name)).toContain('RPC providers');
    expect((await org.call('PATCH', `/api/audiences/${rpc.id}`, { name: 'validators' })).status).toBe(409);
  });

  it('does not rename another organisation audience', async () => {
    const theirs = { id: await testAudienceId(other.orgId) };
    expect((await org.call('PATCH', `/api/audiences/${theirs.id}`, { name: 'Mine now' })).status).toBe(404);
  });
});

describe('a channel and its audiences', () => {
  it('is refused when it is added without one, so no channel is ever without an audience', async () => {
    await expect(newChannel(org.orgId, connectionId, 'C-PLAIN')).rejects.toThrow('Pick an audience for this channel.');
    expect((await listChannels()).find((c) => c.name === 'C-PLAIN')).toBeUndefined();
  });

  it('is put in the audiences it is added with, and counted in them', async () => {
    const validators = (await listAudiences()).find((a) => a.name === 'Validators')!;
    await newChannel(org.orgId, connectionId, 'C-VAL', [validators.id]);
    const row = (await listChannels()).find((c) => c.name === 'C-VAL')!;
    expect(row.audiences.map((a) => a.name)).toEqual(['Validators']);
    expect((await listAudiences()).find((a) => a.name === 'Validators')?.channelCount).toBe(1);
  });

  it('can be in several audiences at once', async () => {
    const all = await listAudiences();
    const ids = [all.find((a) => a.name === 'Validators')!.id, all.find((a) => a.name === 'RPC providers')!.id];
    const channelId = await newChannel(org.orgId, connectionId, 'C-BOTH', ids);
    const res = await org.call('PUT', `/api/channels/${channelId}/audiences`, { audienceIds: ids });
    expect(res.status).toBe(200);
    expect((await listChannels()).find((c) => c.name === 'C-BOTH')!.audiences).toHaveLength(2);
  });

  it('keeps at least one audience', async () => {
    const [ch] = await getDb().select().from(channels).where(eq(channels.externalId, 'C-VAL'));
    expect((await org.call('PUT', `/api/channels/${ch!.id}/audiences`, { audienceIds: [] })).status).toBe(400);
  });

  it('refuses an audience of another organisation, and a channel of another organisation', async () => {
    const [ch] = await getDb().select().from(channels).where(eq(channels.externalId, 'C-VAL'));
    const foreign = await newChannel(other.orgId, otherConnectionId, 'C-FOREIGN', [await testAudienceId(other.orgId)]);
    const theirs = (await listAudiences(other))[0]!;
    expect((await org.call('PUT', `/api/channels/${ch!.id}/audiences`, { audienceIds: [theirs.id] })).status).toBe(404);
    const mine = (await listAudiences())[0]!;
    expect((await org.call('PUT', `/api/channels/${foreign}/audiences`, { audienceIds: [mine.id] })).status).toBe(404);
  });

  it('is changed by an operator, not by a viewer', async () => {
    const [ch] = await getDb().select().from(channels).where(eq(channels.externalId, 'C-VAL'));
    const rpc = (await listAudiences()).find((a) => a.name === 'RPC providers')!;
    expect((await viewer.call('PUT', `/api/channels/${ch!.id}/audiences`, { audienceIds: [rpc.id] })).status).toBe(403);
    expect((await operator.call('PUT', `/api/channels/${ch!.id}/audiences`, { audienceIds: [rpc.id] })).status).toBe(
      200,
    );
  });
});

describe('deleting an audience', () => {
  it('is refused while a channel would be left without any, and names those channels', async () => {
    const exch = await create('Exchanges two');
    const id = ((await exch.json()) as { audience: { id: string } }).audience.id;
    await newChannel(org.orgId, connectionId, 'C-ONLY', [id]);
    const res = await org.call('DELETE', `/api/audiences/${id}`);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { channels: string[] }).channels).toEqual(['C-ONLY']);
  });

  it('works when every channel in it has another audience, or it is empty', async () => {
    const all = await listAudiences();
    const empty = (await (await create('Empty one')).json()) as { audience: { id: string } };
    expect((await org.call('DELETE', `/api/audiences/${empty.audience.id}`)).status).toBe(200);
    const two = all.find((a) => a.name === 'Validators')!;
    const shared = (await (await create('Shared one')).json()) as { audience: { id: string } };
    const chId = await newChannel(org.orgId, connectionId, 'C-SHARED', [two.id, shared.audience.id]);
    expect(chId).toBeTruthy();
    expect((await org.call('DELETE', `/api/audiences/${shared.audience.id}`)).status).toBe(200);
  });

  it('does not delete another organisation audience', async () => {
    const theirs = (await listAudiences(other))[0]!;
    expect((await org.call('DELETE', `/api/audiences/${theirs.id}`)).status).toBe(404);
  });

  it('never leaves a channel without an audience when it is deleted while the channel is being moved', async () => {
    for (let round = 0; round < 5; round++) {
      const a = ((await (await create(`Race A ${round}`)).json()) as { audience: { id: string } }).audience.id;
      const b = ((await (await create(`Race B ${round}`)).json()) as { audience: { id: string } }).audience.id;
      const chId = await newChannel(org.orgId, connectionId, `C-RACE-${round}`, [a, b]);
      await Promise.all([
        org.call('DELETE', `/api/audiences/${a}`),
        org.call('PUT', `/api/channels/${chId}/audiences`, { audienceIds: [a] }),
      ]);
      const channel = (await listChannels()).find((c) => c.id === chId)!;
      expect(channel.audiences.length).toBeGreaterThan(0);
    }
  });
});
