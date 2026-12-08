/** GET /api/partners/:id lists the partner's channels with their health. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { channels, channelHealth, partners, platformConnections } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let partnerId = '';

beforeAll(async () => {
  org = await signUpTestOrg('partnerhealth');
  const db = getDb();
  const [p] = await db
    .insert(partners)
    .values({ orgId: org.orgId, spaceId: org.spaceId, name: 'Northwind' })
    .returning({ id: partners.id });
  partnerId = p!.id;
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'slack', name: 'Workspace', status: 'active', meta: {} })
    .returning({ id: platformConnections.id });
  for (const name of ['working', 'gone']) {
    const [ch] = await db
      .insert(channels)
      .values({
        orgId: org.orgId,
        platformConnectionId: conn!.id,
        partnerId,
        platform: 'slack',
        externalId: `C-${name}`,
        name,
      })
      .returning({ id: channels.id });
    if (name === 'gone') {
      await db
        .insert(channelHealth)
        .values({ channelId: ch!.id, status: 'disconnected', disconnectedAt: new Date('2026-12-01T10:00:00Z') });
    }
  }
}, 30_000);

afterAll(() => removeTestOrg(org));

describe('GET /api/partners/:id', () => {
  it('returns each channel with its health, reading connected when nothing was checked', async () => {
    const res = await org.call('GET', `/api/partners/${partnerId}`);
    const { partner } = (await res.json()) as {
      partner: { channels: { name: string; healthStatus: string; disconnectedAt: string | null }[] };
    };
    const by = (name: string) => partner.channels.find((c) => c.name === name)!;
    expect(by('working')).toMatchObject({ healthStatus: 'connected', disconnectedAt: null });
    expect(by('gone')).toMatchObject({ healthStatus: 'disconnected', disconnectedAt: '2026-12-01T10:00:00.000Z' });
  });
});
