/** The Slack picker list marks added channels, and sync refreshes known channels without joining. Requires a live DATABASE_URL. */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';

const { join, list } = vi.hoisted(() => ({ join: vi.fn(), list: vi.fn() }));
vi.mock('@slack/web-api', () => ({
  WebClient: vi.fn(function (this: Record<string, unknown>) {
    this['conversations'] = { list, join };
  }),
}));
vi.mock('../lib/secrets.js', () => ({
  encryptSecret: (s: string) => `enc:${s}`,
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

import { getDb } from '../database.js';
import { channelAudiences, channels, platformConnections } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let emptyId: string;
let fullId: string;

beforeAll(async () => {
  org = await signUpTestOrg('slackpicker');
  const db = getDb();
  const make = async (name: string) => {
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform: 'slack', name, status: 'active', meta: { token: 'enc:xoxb' } })
      .returning({ id: platformConnections.id });
    return conn!.id;
  };
  fullId = await make('Full');
  emptyId = await make('Empty');
  const [seeded] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: fullId, platform: 'slack', externalId: 'C1', name: 'general' })
    .returning({ id: channels.id });
  await db.insert(channelAudiences).values({ channelId: seeded!.id, audienceId: await testAudienceId(org.orgId) });
}, 30_000);

afterAll(() => removeTestOrg(org));

beforeEach(() => {
  join.mockReset();
  list.mockReset();
  list.mockResolvedValue({
    channels: [
      { id: 'C1', name: 'general', is_private: false, is_member: true },
      { id: 'C2', name: 'random', is_private: false, is_member: false },
    ],
  });
});

describe('Slack channel picker routes', () => {
  it('marks channels the organisation already added', async () => {
    const res = await org.call('GET', `/api/connectors/slack/connections/${fullId}/channels`);
    const { channels: out } = (await res.json()) as { channels: { id: string; added: boolean }[] };
    expect(out.map((c) => [c.id, c.added])).toEqual([
      ['C1', true],
      ['C2', false],
    ]);
  });

  it('sync refreshes known channels and joins none', async () => {
    const res = await org.call('POST', `/api/connectors/slack/connections/${fullId}/sync`);
    expect(await res.json()).toEqual({ imported: 1, skipped: 1, refused: [] });
    expect(join).not.toHaveBeenCalled();
  });

  it('sync does nothing for a connection with no channels yet', async () => {
    const res = await org.call('POST', `/api/connectors/slack/connections/${emptyId}/sync`);
    expect(await res.json()).toEqual({ imported: 0, skipped: 0, refused: [] });
    expect(list).not.toHaveBeenCalled();
  });
});
