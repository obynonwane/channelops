/** A channel is never created without an audience. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { getDb } from '../database.js';
import { platformConnections } from '../db/index.js';
import { insertChannelIfNew, upsertChannel } from '../repositories/channels.js';
import { ensureAudience } from '../repositories/audiences.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let connectionId: string;

beforeAll(async () => {
  org = await signUpTestOrg('audreq');
  const [c] = await getDb()
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Acme', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  connectionId = c!.id;
}, 60_000);

afterAll(async () => {
  await removeTestOrg(org);
});

const here = () => ({ spaceId: org.spaceId, assignedBy: org.userId });
const base = () => ({
  orgId: org.orgId,
  platformConnectionId: connectionId,
  externalId: `C${Math.random()}`,
  name: 'x',
});

describe('every channel has an audience', () => {
  it('upsertChannel refuses a channel with no audience', async () => {
    await expect(
      upsertChannel(getDb(), { ...base(), platform: 'slack' }, { ...here(), audienceIds: [] }),
    ).rejects.toThrow('Pick an audience for this channel.');
    await expect(upsertChannel(getDb(), { ...base(), platform: 'slack' }, here())).rejects.toThrow(
      'Pick an audience for this channel.',
    );
  });

  it('insertChannelIfNew refuses a channel with no audience', async () => {
    await expect(insertChannelIfNew(getDb(), { ...base(), ...here(), platform: 'email' }, [])).rejects.toThrow(
      'Pick an audience for this channel.',
    );
  });

  it('insertChannelIfNew links the given audience', async () => {
    const aud = await ensureAudience(getDb(), { orgId: org.orgId, spaceId: org.spaceId }, 'Imports', null);
    expect(await insertChannelIfNew(getDb(), { ...base(), ...here(), platform: 'email' }, [aud.id])).toBe(true);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

describe('a channel that already has an audience', () => {
  it('keeps its audiences when it is added again with another one', async () => {
    const first = await ensureAudience(getDb(), { orgId: org.orgId, spaceId: org.spaceId }, 'Exchanges', null);
    const second = await ensureAudience(getDb(), { orgId: org.orgId, spaceId: org.spaceId }, 'Partners', null);
    const data = { ...base(), platform: 'slack' as const };
    await upsertChannel(getDb(), data, { ...here(), audienceIds: [first.id] });
    const row = await upsertChannel(getDb(), data, { ...here(), audienceIds: [second.id] });
    const listed = await org.call('GET', '/api/channels');
    const channel = (
      (await listed.json()) as { channels: { id: string; audiences: { name: string }[] }[] }
    ).channels.find((c) => c.id === row.id);
    expect(channel?.audiences.map((a) => a.name)).toEqual(['Exchanges']);
  });
});

describe('who inserts into channels', () => {
  it('only the two repository functions do', () => {
    const root = join(import.meta.dirname, '..');
    const offenders = sourceFiles(root).filter(
      (f) =>
        /\.insert\(\s*channels\s*\)/.test(readFileSync(f, 'utf8')) && !f.endsWith(join('repositories', 'channels.ts')),
    );
    expect(offenders).toEqual([]);
  });
});
