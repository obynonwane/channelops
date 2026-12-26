/** Adding a Telegram chat that the same company once removed puts it back in use. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channels, platformConnections } from '../db/index.js';
import { addTelegramChannel } from '../services/telegram-connector.js';
import { signUpTestOrg, removeTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let connectionId: string;
let audienceId: string;

beforeAll(async () => {
  org = await signUpTestOrg('readd');
  audienceId = await testAudienceId(org.orgId);
  connectionId = (
    await getDb()
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform: 'telegram', name: '@Readd', status: 'active', meta: { sharedBot: false } })
      .returning({ id: platformConnections.id })
  )[0]!.id;
}, 60_000);

afterAll(() => removeTestOrg(org));

describe('adding a chat that was removed before', () => {
  it('makes the channel live again', async () => {
    const add = () =>
      addTelegramChannel(getDb(), org.orgId, {
        chatId: '-1007770001',
        chatName: 'Readded',
        env: 'live',
        audienceIds: [audienceId],
        spaceId: org.spaceId,
        assignedBy: org.userId,
        connectionId,
      });
    const first = await add();
    await getDb().update(channels).set({ removedAt: new Date() }).where(eq(channels.id, first.id));
    const again = await add();
    expect(again.id).toBe(first.id);
    const [row] = await getDb().select().from(channels).where(eq(channels.id, first.id));
    expect(row?.removedAt).toBeNull();
  });
});
