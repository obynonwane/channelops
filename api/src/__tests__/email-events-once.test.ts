/** A bounce or complaint event is applied once, however often the provider delivers it. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { blockList, emailBounces } from '../db/index.js';
import { applyEmailEvent } from '../services/email-events.js';
import { addEmailChannel, clearEmailEvents } from './helpers/email-channel.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('events-once');
});
afterAll(async () => {
  await clearEmailEvents(org);
  await removeTestOrg(org);
});

const rows = (address: string) => db.select().from(emailBounces).where(eq(emailBounces.email, address));

describe('an event delivered twice', () => {
  it('records a hard bounce once, with its event id and sending domain', async () => {
    const address = await addEmailChannel(org);
    const event = {
      type: 'bounced',
      eventId: 'e-1',
      address,
      hard: true,
      code: '5.1.1',
      domain: 'mail.example',
    } as const;
    await applyEmailEvent(db, event);
    await applyEmailEvent(db, event);
    const stored = await rows(address);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ bounceType: 'hard', eventId: 'e-1', fromDomain: 'mail.example' });
  });

  it('records a complaint once, with a time, and blocks the address', async () => {
    const address = await addEmailChannel(org);
    const event = { type: 'complained', eventId: 'c-1', address } as const;
    await applyEmailEvent(db, event);
    await applyEmailEvent(db, event);
    const stored = await rows(address);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ bounceType: 'complaint' });
    expect(stored[0]!.createdAt).toBeInstanceOf(Date);
    const blocked = await db.select().from(blockList).where(eq(blockList.identifier, address));
    expect(blocked).toHaveLength(1);
    expect(blocked[0]!.reason).toBe('complaint');
  });

  it('keeps two events with different ids', async () => {
    const address = await addEmailChannel(org);
    await applyEmailEvent(db, { type: 'bounced', eventId: 'a', address, hard: false });
    await applyEmailEvent(db, { type: 'bounced', eventId: 'b', address, hard: false });
    expect(await rows(address)).toHaveLength(2);
  });

  it('does not apply a recorded event again, even after the block was removed', async () => {
    const address = await addEmailChannel(org);
    await applyEmailEvent(db, { type: 'bounced', eventId: 'same', address, hard: true });
    await db.delete(blockList).where(eq(blockList.identifier, address));
    await applyEmailEvent(db, { type: 'bounced', eventId: 'same', address, hard: true });
    expect(await db.select().from(blockList).where(eq(blockList.identifier, address))).toHaveLength(0);
  });
});
