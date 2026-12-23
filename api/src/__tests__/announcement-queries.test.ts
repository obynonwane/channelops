/**
 * Announcement routes that read or write related tables: versions, votes, link stats, acknowledgements,
 * corrections, the duplicate and volume send guards, and SMS retry.
 *
 * Requires a live DATABASE_URL (a throwaway user, organisation and space are created and removed).
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  baUser,
  baSession,
  users,
  orgs,
  spaces,
  spaceMembers,
  announcements,
  approvalVotes,
  linkClicks,
  announcementAcks,
  correctionLog,
  deliveryLog,
  channels,
  partners,
  platformConnections,
  auditLog,
} from '../db/index.js';
import { eq } from 'drizzle-orm';

const { correctionAdd, dispatchAdd } = vi.hoisted(() => ({ correctionAdd: vi.fn(), dispatchAdd: vi.fn() }));

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: correctionAdd },
  channelDispatchQueue: { add: dispatchAdd },
}));

const EMAIL = `vitest-annq-${Date.now()}@example.com`;
const PASSWORD = 'Test!Password1234';

let cookie = '';
let userId = '';
let orgId = '';
let spaceId = '';

const call = (method: string, path: string, body?: unknown) =>
  app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );

async function insertAnnouncement(over: Partial<typeof announcements.$inferInsert> = {}): Promise<string> {
  const [row] = await getDb()
    .insert(announcements)
    .values({ orgId, spaceId, title: 'Quarterly update', source: 'v0', createdBy: userId, ...over })
    .returning({ id: announcements.id });
  return row!.id;
}

beforeAll(async () => {
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: 'Announcement Queries' }),
    }),
  );
  expect(res.status, 'sign-up').toBe(200);
  userId = ((await res.json()) as { user: { id: string } }).user.id;
  cookie = `better-auth.session_token=${(res.headers.get('set-cookie') ?? '').match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? ''}`;
  const db = getDb();
  const appUser = await db.query.users.findFirst({ where: eq(users.id, userId) });
  orgId = appUser?.orgId ?? '';
  spaceId = (await db.query.spaces.findFirst({ where: eq(spaces.orgId, orgId) }))?.id ?? '';
}, 30_000);

afterAll(async () => {
  const db = getDb();
  if (orgId) {
    await db.delete(auditLog).where(eq(auditLog.orgId, orgId));
    await db.delete(correctionLog).where(eq(correctionLog.orgId, orgId));
    await db.delete(announcements).where(eq(announcements.orgId, orgId));
    await db.delete(channels).where(eq(channels.orgId, orgId));
    await db.delete(platformConnections).where(eq(platformConnections.orgId, orgId));
    await db.delete(partners).where(eq(partners.orgId, orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, userId));
    await db.delete(spaces).where(eq(spaces.orgId, orgId));
    await db.delete(users).where(eq(users.orgId, orgId));
    await db.delete(orgs).where(eq(orgs.id, orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, userId));
  await db.delete(baUser).where(eq(baUser.id, userId));
});

beforeEach(() => {
  correctionAdd.mockReset();
  dispatchAdd.mockReset();
});

describe('version history', () => {
  it('saves the previous source when a draft source changes, lists newest first and restores one', async () => {
    const id = await insertAnnouncement({ source: 'first' });

    expect((await call('PATCH', `/api/announcements/${id}`, { source: 'second' })).status).toBe(200);
    const manual = await call('POST', `/api/announcements/${id}/versions`, {});
    expect(manual.status).toBe(201);
    const saved = (await manual.json()) as { version: { version: number; source: string; saveType: string } };
    expect(saved.version).toMatchObject({ version: 2, source: 'second', saveType: 'manual' });

    const list = (await (await call('GET', `/api/announcements/${id}/versions`)).json()) as {
      versions: { version: number; source: string; saveType: string }[];
    };
    expect(list.versions.map((v) => [v.version, v.source, v.saveType])).toEqual([
      [2, 'second', 'manual'],
      [1, 'first', 'auto'],
    ]);

    const restored = await call('POST', `/api/announcements/${id}/versions/1/restore`);
    expect(restored.status).toBe(200);
    expect(((await restored.json()) as { announcement: { source: string } }).announcement.source).toBe('first');
    expect((await call('POST', `/api/announcements/${id}/versions/9/restore`)).status).toBe(404);
  });

  it('refuses to restore a version on an announcement that is not a draft', async () => {
    const id = await insertAnnouncement({ status: 'sent' });
    expect((await call('POST', `/api/announcements/${id}/versions/1/restore`)).status).toBe(400);
  });

  it('does not show another organisation’s announcement', async () => {
    const missing = '00000000-0000-0000-0000-000000000000';
    expect((await call('GET', `/api/announcements/${missing}/versions`)).status).toBe(404);
    expect((await call('POST', `/api/announcements/${missing}/versions`, {})).status).toBe(404);
    expect((await call('GET', `/api/announcements/${missing}/votes`)).status).toBe(404);
    expect((await call('GET', `/api/announcements/${missing}/link-stats`)).status).toBe(404);
  });
});

describe('votes and link stats', () => {
  it('lists approval votes with the approver’s name', async () => {
    const id = await insertAnnouncement({ status: 'pending_approval' });
    await getDb()
      .insert(approvalVotes)
      .values({ announcementId: id, approverId: userId, vote: 'approved', note: 'ok' });
    const body = (await (await call('GET', `/api/announcements/${id}/votes`)).json()) as {
      votes: { approverId: string; approverName: string; vote: string; note: string }[];
    };
    expect(body.votes).toHaveLength(1);
    expect(body.votes[0]).toMatchObject({
      approverId: userId,
      approverName: 'Announcement Queries',
      vote: 'approved',
      note: 'ok',
    });
  });

  it('lists the link clicks recorded for the announcement', async () => {
    const id = await insertAnnouncement({ status: 'sent' });
    await getDb()
      .insert(linkClicks)
      .values({
        announcementId: id,
        originalUrl: 'https://example.com/a',
        shortCode: `lq-${Date.now()}`,
        clickCount: 3,
      });
    const body = (await (await call('GET', `/api/announcements/${id}/link-stats`)).json()) as {
      links: { originalUrl: string; clickCount: number }[];
    };
    expect(body.links).toEqual([expect.objectContaining({ originalUrl: 'https://example.com/a', clickCount: 3 })]);
  });
});

describe('corrections', () => {
  it('records a correction for a sent announcement and queues it', async () => {
    const id = await insertAnnouncement({ status: 'sent' });
    const res = await call('POST', `/api/announcements/${id}/correct`, { correctedSource: 'fixed' });
    expect(res.status).toBe(201);
    const { correctionId, status } = (await res.json()) as { correctionId: string; status: string };
    expect(status).toBe('pending');
    expect(correctionAdd).toHaveBeenCalledWith('dispatch', { correctionId });
    const row = await getDb().query.correctionLog.findFirst({ where: eq(correctionLog.id, correctionId) });
    expect(row).toMatchObject({ announcementId: id, orgId, correctedSource: 'fixed', correctionType: 'both' });
  });

  it('refuses a correction for an announcement that has not been sent', async () => {
    const id = await insertAnnouncement({ status: 'draft' });
    const res = await call('POST', `/api/announcements/${id}/correct`, { correctedSource: 'fixed' });
    expect(res.status).toBe(400);
    expect(correctionAdd).not.toHaveBeenCalled();
  });
});

async function seedRecentDeliveries(announcementId: string, count: number) {
  const db = getDb();
  const [conn] = await db
    .insert(platformConnections)
    .values({ orgId, platform: 'telegram', name: 'bot' })
    .returning({ id: platformConnections.id });
  const made = await db
    .insert(channels)
    .values(
      Array.from({ length: count }, (_, i) => ({
        orgId,
        platformConnectionId: conn!.id,
        platform: 'telegram' as const,
        externalId: `vol-${Date.now()}-${i}`,
        name: `c${i}`,
      })),
    )
    .returning({ id: channels.id });
  await db
    .insert(deliveryLog)
    .values(made.map((ch) => ({ announcementId, channelId: ch.id, status: 'sent' as const, sentAt: new Date() })));
}

describe('send guards', () => {
  it('warns when an announcement with the same title was sent in the last 30 minutes, unless forced', async () => {
    const title = `Same title ${Date.now()}`;
    const earlier = await insertAnnouncement({ title, status: 'sent' });
    const id = await insertAnnouncement({ title });
    const res = await call('POST', `/api/announcements/${id}/submit`, {});
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ conflictId: earlier, requiresConfirmation: true });
    const forced = await call('POST', `/api/announcements/${id}/submit`, { force: true });
    expect(forced.status).not.toBe(409);
  });

  it('warns when today’s deliveries are far above the 30-day average, unless forced', async () => {
    const db = getDb();
    const past = await insertAnnouncement({ title: `Volume past ${Date.now()}`, status: 'sent' });
    await seedRecentDeliveries(past, 10);

    const id = await insertAnnouncement({ title: `Volume now ${Date.now()}` });
    const res = await call('POST', `/api/announcements/${id}/submit`, {});
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ volumeAnomaly: true, currentDayCount: 10, requiresConfirmation: true });
    expect((await call('POST', `/api/announcements/${id}/submit`, { force: true })).status).not.toBe(409);
    await db.delete(deliveryLog).where(eq(deliveryLog.announcementId, past));
  });
});

describe('the volume warning floor', () => {
  it('stays quiet below 10 deliveries in 24 hours, however low the 30-day average is', async () => {
    const db = getDb();
    const past = await insertAnnouncement({ title: `Floor past ${Date.now()}`, status: 'sent' });
    await seedRecentDeliveries(past, 9);
    const id = await insertAnnouncement({ title: `Floor now ${Date.now()}` });
    const res = await call('POST', `/api/announcements/${id}/submit`, {});
    // An unformatted announcement is refused after the guards, so this error shows the volume guard let it through.
    expect(await res.json()).toEqual({ error: 'Error: Format the announcement before submitting' });
    await db.delete(deliveryLog).where(eq(deliveryLog.announcementId, past));
  });
});

describe('confirming one send guard', () => {
  it('confirms each guard on its own: confirming the repeat title does not skip the volume check', async () => {
    const db = getDb();
    const title = `Own guard ${Date.now()}`;
    const past = await insertAnnouncement({ title, status: 'sent' });
    await seedRecentDeliveries(past, 10);
    const id = await insertAnnouncement({ title });

    expect(await (await call('POST', `/api/announcements/${id}/submit`, {})).json()).toMatchObject({
      conflictId: past,
    });
    const afterRepeat = await call('POST', `/api/announcements/${id}/submit`, { confirm: ['duplicate'] });
    expect(afterRepeat.status).toBe(409);
    expect(await afterRepeat.json()).toMatchObject({ volumeAnomaly: true });
    const both = await call('POST', `/api/announcements/${id}/submit`, { confirm: ['duplicate', 'volume'] });
    expect(both.status).not.toBe(409);
    await db.delete(deliveryLog).where(eq(deliveryLog.announcementId, past));
  });
});

describe('acknowledgements', () => {
  async function partnerWithAck(name: string, status: 'pending' | 'acknowledged', announcementId: string) {
    const db = getDb();
    const [partner] = await db
      .insert(partners)
      .values({ orgId, spaceId, name, meta: { contactEmail: `${name}@example.com` } })
      .returning({ id: partners.id });
    await db.insert(announcementAcks).values({
      announcementId,
      partnerId: partner!.id,
      status,
      ackToken: `tok-${name}-${Date.now()}`,
      platform: 'email',
    });
    return partner!.id;
  }

  it('lists acknowledgement status per partner', async () => {
    const id = await insertAnnouncement({ status: 'sent', requestAck: true });
    const partnerId = await partnerWithAck('acme', 'acknowledged', id);
    const body = (await (await call('GET', `/api/announcements/${id}/acks`)).json()) as {
      acks: { partnerId: string; partnerName: string; status: string }[];
    };
    expect(body.acks).toEqual([expect.objectContaining({ partnerId, partnerName: 'acme', status: 'acknowledged' })]);
  });

  it('lists the confirmation of a channel with no partner under its channel name', async () => {
    const id = await insertAnnouncement({ status: 'sent', requestAck: true });
    await getDb()
      .insert(announcementAcks)
      .values({
        announcementId: id,
        partnerId: null,
        channelLabel: 'Open house',
        status: 'pending',
        ackToken: `tok-${Date.now()}`,
      });
    const body = (await (await call('GET', `/api/announcements/${id}/acks`)).json()) as {
      acks: { partnerId: string | null; partnerName: string; status: string }[];
    };
    expect(body.acks).toEqual([
      expect.objectContaining({ partnerId: null, partnerName: 'Open house', status: 'pending' }),
    ]);
    const remind = await (await call('POST', `/api/announcements/${id}/acks/remind`)).json();
    expect(remind).toMatchObject({ ok: true, pendingCount: 1 });
  });

  it('counts pending partners when reminding and sends nothing without an email provider key', async () => {
    vi.stubEnv('EMAIL_PROVIDER', 'resend');
    vi.stubEnv('RESEND_API_KEY', '');
    const id = await insertAnnouncement({ status: 'sent', requestAck: true });
    await partnerWithAck('pending-one', 'pending', id);
    await partnerWithAck('done-one', 'acknowledged', id);
    const body = await (await call('POST', `/api/announcements/${id}/acks/remind`)).json();
    expect(body).toEqual({ ok: true, pendingCount: 1, remindersSent: 0 });
    vi.unstubAllEnvs();
  });
});

describe('SMS retry', () => {
  async function failedSmsDelivery(meta: Record<string, unknown>, platform = 'sms') {
    const db = getDb();
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId, platform, name: 'sms', meta })
      .returning({ id: platformConnections.id });
    const [ch] = await db
      .insert(channels)
      .values({
        orgId,
        platformConnectionId: conn!.id,
        platform,
        externalId: `+1${Date.now()}${Math.random()}`,
        name: 's',
      })
      .returning({ id: channels.id });
    const id = await insertAnnouncement({ status: 'sent' });
    await db.insert(deliveryLog).values({ announcementId: id, channelId: ch!.id, status: 'failed', error: 'boom' });
    return { id, channelId: ch!.id };
  }

  it('does nothing when no failed delivery uses the credits path', async () => {
    const { id } = await failedSmsDelivery({ accountSid: 'AC1' });
    expect(await (await call('POST', `/api/announcements/${id}/retry-sms-failed`)).json()).toEqual({ retried: 0 });
    expect(dispatchAdd).not.toHaveBeenCalled();
  });

  it('re-queues the failed send and resets its delivery status when credits suffice', async () => {
    const { id, channelId } = await failedSmsDelivery({});
    const res = await call('POST', `/api/announcements/${id}/retry-sms-failed`);
    expect(await res.json()).toEqual({ retried: 1 });
    expect(dispatchAdd).toHaveBeenCalledWith('channel-dispatch', {
      announcementId: id,
      channelId,
      env: 'live',
      manual: true,
    });
    const row = await getDb().query.deliveryLog.findFirst({ where: eq(deliveryLog.channelId, channelId) });
    expect(row).toMatchObject({ status: 'pending', error: null });
  });
});
