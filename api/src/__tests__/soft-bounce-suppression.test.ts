/** Enough soft bounces within the window put an address on the block list; the numbers are staff settings. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { blockList, emailBounces, systemSettings } from '../db/index.js';
import { applyEmailEvent } from '../services/email-events.js';
import { addEmailChannel, clearEmailEvents } from './helpers/email-channel.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('soft-bounce');
});
afterAll(async () => {
  await clearEmailEvents(org);
  await removeTestOrg(org);
});

const soft = (address: string, id: string) =>
  applyEmailEvent(db, { type: 'bounced', eventId: id, address, hard: false });
const blocked = (address: string) => db.select().from(blockList).where(eq(blockList.identifier, address));

describe('soft bounces', () => {
  it('are seeded at three in seven days', async () => {
    const rowsFor = await db.select().from(systemSettings);
    const value = (key: string) => rowsFor.find((r) => r.key === key)?.value;
    expect(value('email_soft_bounce_count')).toBe('3');
    expect(value('email_soft_bounce_days')).toBe('7');
  });

  it('block the address at the third within the window, with the reason bounce', async () => {
    const address = await addEmailChannel(org);
    await soft(address, 's1');
    await soft(address, 's2');
    expect(await blocked(address)).toHaveLength(0);
    await soft(address, 's3');
    const rows = await blocked(address);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.reason).toBe('bounce');
  });

  it('do not count the same event twice', async () => {
    const address = await addEmailChannel(org);
    await soft(address, 'd1');
    await soft(address, 'd1');
    await soft(address, 'd1');
    expect(await blocked(address)).toHaveLength(0);
  });

  it('do not count when older than the window', async () => {
    const address = await addEmailChannel(org);
    await soft(address, 'o1');
    await soft(address, 'o2');
    await db
      .update(emailBounces)
      .set({ createdAt: new Date(Date.now() - 8 * 86_400_000) })
      .where(eq(emailBounces.email, address));
    await soft(address, 'o3');
    expect(await blocked(address)).toHaveLength(0);
  });
});
