/** Delivery marks, the waiting list and the trial restore, against a real database. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { eq, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { announcements, channels, deliveryLog, orgs, platformConnections, whatsappTemplates } from '../db/index.js';
import {
  listWaitingDeliveries,
  markDeliveryByMessageIdAcrossOrgs,
  updateTemplateStatusByMetaIdAcrossOrgs,
} from '../repositories/whatsapp.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
let other: TestOrg;
let channelId = '';
const ids = { a: '', b: '', c: '' };

const at = (s: string) => new Date(s);
const row = async (announcementId: string) =>
  (await getDb().query.deliveryLog.findFirst({ where: eq(deliveryLog.announcementId, announcementId) }))!;

async function seed(o: TestOrg, externalId: string) {
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId: o.orgId, platform: 'whatsapp', name: 'WA', status: 'active' })
    .returning({ id: platformConnections.id });
  const [ch] = await db
    .insert(channels)
    .values({ orgId: o.orgId, platformConnectionId: conn!.id, platform: 'whatsapp', externalId, name: 'P' })
    .returning({ id: channels.id });
  return ch!.id;
}

async function announce(o: TestOrg, title: string, createdAt: string) {
  const [a] = await getDb()
    .insert(announcements)
    .values({ orgId: o.orgId, spaceId: o.spaceId, title, source: 's', createdBy: o.userId, createdAt: at(createdAt) })
    .returning({ id: announcements.id });
  return a!.id;
}

beforeAll(async () => {
  org = await signUpTestOrg('wa-marks');
  other = await signUpTestOrg('wa-marks-other');
  channelId = await seed(org, '+447700900001');
  const otherChannel = await seed(other, '+447700900002');
  ids.a = await announce(org, 'old', '2027-01-01T10:00:00Z');
  ids.b = await announce(org, 'new', '2027-01-02T10:00:00Z');
  ids.c = await announce(org, 'sent', '2027-01-03T10:00:00Z');
  const foreign = await announce(other, 'foreign', '2027-01-02T12:00:00Z');
  const db = getDb();
  await db.insert(deliveryLog).values([
    { announcementId: ids.a, channelId, status: 'waiting', messageId: 'wamid.A' },
    { announcementId: ids.b, channelId, status: 'waiting', messageId: 'wamid.B' },
    { announcementId: ids.c, channelId, status: 'sent', messageId: 'wamid.C' },
    { announcementId: foreign, channelId: otherChannel, status: 'waiting', messageId: 'wamid.F' },
  ]);
}, 120_000);

afterAll(async () => {
  await removeTestOrg(org);
  await removeTestOrg(other);
});

describe('waiting deliveries', () => {
  it('lists a channel’s waiting deliveries newest announcement first, and no other organisation’s', async () => {
    const waiting = await listWaitingDeliveries(getDb(), org.orgId, channelId);
    expect(waiting.map((w) => w.announcementId)).toEqual([ids.b, ids.a]);
    expect(await listWaitingDeliveries(getDb(), other.orgId, channelId)).toEqual([]);
  });
});

describe('marks', () => {
  it('delivered sets the time once and a later delivered does not move it', async () => {
    const db = getDb();
    await markDeliveryByMessageIdAcrossOrgs(db, 'wamid.C', { status: 'delivered', at: at('2027-01-03T10:01:00Z') });
    await markDeliveryByMessageIdAcrossOrgs(db, 'wamid.C', { status: 'delivered', at: at('2027-01-03T10:09:00Z') });
    expect((await row(ids.c)).deliveredAt).toEqual(at('2027-01-03T10:01:00Z'));
  });

  it('read sets the read time and fills a missing delivered time', async () => {
    const db = getDb();
    await markDeliveryByMessageIdAcrossOrgs(db, 'wamid.B', { status: 'read', at: at('2027-01-02T11:00:00Z') });
    const r = await row(ids.b);
    expect(r.readAt).toEqual(at('2027-01-02T11:00:00Z'));
    expect(r.deliveredAt).toEqual(at('2027-01-02T11:00:00Z'));
    expect(r.status).toBe('waiting');
  });

  it('failed fails a sent or waiting delivery with the reason', async () => {
    await markDeliveryByMessageIdAcrossOrgs(getDb(), 'wamid.A', { status: 'failed', at: new Date(), reason: 'No.' });
    expect(await row(ids.a)).toMatchObject({ status: 'failed', error: 'No.' });
  });

  it('failed does not undo a delivery that already arrived', async () => {
    await markDeliveryByMessageIdAcrossOrgs(getDb(), 'wamid.C', { status: 'failed', at: new Date(), reason: 'No.' });
    expect((await row(ids.c)).status).toBe('sent');
  });

  it('an unknown message id changes nothing', async () => {
    await markDeliveryByMessageIdAcrossOrgs(getDb(), 'wamid.NONE', { status: 'read', at: new Date() });
    expect((await row(ids.b)).readAt).toEqual(at('2027-01-02T11:00:00Z'));
  });
});

describe('limited to one organisation', () => {
  it('a mark for another organisation’s message id changes nothing, and the owner’s still works', async () => {
    const db = getDb();
    await markDeliveryByMessageIdAcrossOrgs(db, 'wamid.F', { status: 'read', at: new Date() }, org.orgId);
    const foreign = await db.query.deliveryLog.findFirst({ where: eq(deliveryLog.messageId, 'wamid.F') });
    expect(foreign?.readAt).toBeNull();
    await markDeliveryByMessageIdAcrossOrgs(db, 'wamid.F', { status: 'read', at: new Date() }, other.orgId);
    const owned = await db.query.deliveryLog.findFirst({ where: eq(deliveryLog.messageId, 'wamid.F') });
    expect(owned?.readAt).not.toBeNull();
  });

  it('a template status for another organisation’s template id changes nothing', async () => {
    const db = getDb();
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId: other.orgId, platform: 'whatsapp', name: 'T', status: 'active' })
      .returning({ id: platformConnections.id });
    await db.insert(whatsappTemplates).values({
      orgId: other.orgId,
      connectionId: conn!.id,
      templateName: 'n',
      templateId: 'META-T-1',
      bodyText: 'b',
      status: 'APPROVED',
    });
    await updateTemplateStatusByMetaIdAcrossOrgs(db, 'META-T-1', 'REJECTED', 'x', org.orgId);
    const t = await db.query.whatsappTemplates.findFirst({ where: eq(whatsappTemplates.templateId, 'META-T-1') });
    expect(t?.status).toBe('APPROVED');
    await updateTemplateStatusByMetaIdAcrossOrgs(db, 'META-T-1', 'REJECTED', 'x', other.orgId);
    const after = await db.query.whatsappTemplates.findFirst({ where: eq(whatsappTemplates.templateId, 'META-T-1') });
    expect(after?.status).toBe('REJECTED');
  });
});

describe('migration 0149 trial restore', () => {
  const restore = () => {
    const text = readFileSync(
      new URL('../../migrations/0149_whatsapp_delivery_marks_and_trial_restore.sql', import.meta.url),
      'utf8',
    );
    return text.slice(text.indexOf('UPDATE orgs'), text.indexOf(';', text.indexOf('UPDATE orgs')) + 1);
  };

  it('gives back the days left, and leaves other pauses alone', async () => {
    const db = getDb();
    await db
      .update(orgs)
      .set({
        trialPausedAt: new Date(),
        trialPausedReason: 'whatsapp_approval_pending',
        trialDaysRemainingAtPause: 9,
        trialEndsAt: new Date('9999-12-31T00:00:00Z'),
      })
      .where(eq(orgs.id, org.orgId));
    await db
      .update(orgs)
      .set({ trialPausedAt: new Date(), trialPausedReason: '10dlc', trialDaysRemainingAtPause: 5 })
      .where(eq(orgs.id, other.orgId));
    await db.execute(sql.raw(restore()));
    const restored = (await db.query.orgs.findFirst({ where: eq(orgs.id, org.orgId) }))!;
    expect(restored.trialPausedAt).toBeNull();
    expect(restored.trialPausedReason).toBeNull();
    expect(restored.trialDaysRemainingAtPause).toBeNull();
    const days = (restored.trialEndsAt!.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(8.9);
    expect(days).toBeLessThan(9.1);
    const untouched = (await db.query.orgs.findFirst({ where: eq(orgs.id, other.orgId) }))!;
    expect(untouched.trialPausedReason).toBe('10dlc');
  });
});
