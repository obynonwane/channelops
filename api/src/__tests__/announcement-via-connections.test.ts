/** Choosing which bot sends: validated on save, and checked against the groups before a reminder is set up (ADR 0033). Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { getDb } from '../database.js';
import { announcements, platformConnections, reminderConfigs, reminderTargets } from '../db/index.js';
import { eq } from 'drizzle-orm';
import { encryptSecret } from '../lib/secrets.js';
import { upsertChannel } from '../repositories/channels.js';
import { setConnectionAudiences } from '../repositories/connection-audiences.js';
import { signUpTestOrg, removeTestOrg, testAudienceId, type TestOrg } from './helpers/test-org.js';

vi.mock('../services/reminder-schedule.js', () => ({
  addReminderJob: vi.fn().mockResolvedValue(undefined),
  removeReminderJob: vi.fn().mockResolvedValue(undefined),
}));

let org: TestOrg;
let other: TestOrg;
let homeId: string;
let secondId: string;
let foreignId: string;
let channelId: string;
let audienceId: string;

const bot = async (orgId: string, name: string, token: string) =>
  (
    await getDb()
      .insert(platformConnections)
      .values({
        orgId,
        platform: 'telegram',
        name,
        status: 'active',
        meta: { sharedBot: false, token: encryptSecret(token) },
      })
      .returning({ id: platformConnections.id })
  )[0]!.id;

const telegramSays = (body: unknown) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body))));

const reminder = (via: Record<string, string>) =>
  org.call('POST', '/api/reminders', {
    spaceId: org.spaceId,
    title: 'Check in',
    message: 'Please confirm',
    channelIds: [channelId],
    viaConnections: via,
  });

beforeAll(async () => {
  org = await signUpTestOrg('via');
  other = await signUpTestOrg('viaother');
  audienceId = await testAudienceId(org.orgId);
  homeId = await bot(org.orgId, '@HomeBot', '111:aaa');
  secondId = await bot(org.orgId, '@SecondBot', '222:bbb');
  foreignId = await bot(other.orgId, '@OtherBot', '333:ccc');
  const channel = await upsertChannel(
    getDb(),
    {
      orgId: org.orgId,
      platformConnectionId: homeId,
      platform: 'telegram',
      externalId: '-100999',
      name: 'Asia group',
      env: 'live',
    },
    { audienceIds: [audienceId] },
  );
  channelId = channel.id;
}, 90_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  await getDb().delete(reminderTargets).where(eq(reminderTargets.channelId, channelId));
  await getDb().delete(reminderConfigs).where(eq(reminderConfigs.orgId, org.orgId));
  await removeTestOrg(org);
  await removeTestOrg(other);
});

describe('saving a draft with a chosen bot', () => {
  const draft = { spaceId: '', title: 'News', source: 'Hello' };

  it('keeps the choice on the announcement', async () => {
    const res = await org.call('POST', '/api/announcements', {
      ...draft,
      spaceId: org.spaceId,
      viaConnections: { telegram: secondId },
    });
    const body = (await res.json()) as { announcement: { id: string } };
    expect(res.status).toBe(201);
    const [row] = await getDb().select().from(announcements).where(eq(announcements.id, body.announcement.id));
    expect(row?.viaConnections).toEqual({ telegram: secondId });
  });

  it('refuses a bot of another organisation', async () => {
    const res = await org.call('POST', '/api/announcements', {
      ...draft,
      spaceId: org.spaceId,
      viaConnections: { telegram: foreignId },
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('That Telegram bot or app is not available.');
  });

  it('refuses a bot chosen for the wrong platform when a draft is changed', async () => {
    const made = (await (await org.call('POST', '/api/announcements', { ...draft, spaceId: org.spaceId })).json()) as {
      announcement: { id: string };
    };
    const res = await org.call('PATCH', `/api/announcements/${made.announcement.id}`, {
      viaConnections: { slack: secondId },
    });
    expect(res.status).toBe(400);
  });
});

describe('setting up a reminder through a chosen bot', () => {
  it('is accepted when the bot is in the group', async () => {
    telegramSays({ ok: true, result: { status: 'member' } });
    const res = await reminder({ telegram: secondId });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { reminder: { id: string } };
    const [row] = await getDb().select().from(reminderConfigs).where(eq(reminderConfigs.id, body.reminder.id));
    expect(row?.viaConnections).toEqual({ telegram: secondId });
  });

  it('is refused in plain words, naming the group, when the bot is not in it', async () => {
    telegramSays({ ok: false, error_code: 400, description: 'Bad Request: chat not found' });
    const res = await reminder({ telegram: secondId });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(
      'The bot is not in these groups: Asia group. Add it there, then try again.',
    );
  });

  it('is accepted when Telegram cannot say', async () => {
    telegramSays({ ok: false, error_code: 500, description: 'Internal error' });
    expect((await reminder({ telegram: secondId })).status).toBe(201);
  });

  it('is refused when the bot is limited to audiences the group is not in', async () => {
    const elsewhere = await testAudienceId(org.orgId, 'Elsewhere');
    await setConnectionAudiences(getDb(), org.orgId, secondId, [elsewhere]);
    telegramSays({ ok: true, result: { status: 'member' } });
    const res = await reminder({ telegram: secondId });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('No bot or app can send here: Asia group.');
    await setConnectionAudiences(getDb(), org.orgId, secondId, []);
  });
});
