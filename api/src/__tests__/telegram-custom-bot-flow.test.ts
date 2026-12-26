/**
 * A bot of the organisation's own, end to end through the real app and the test database: connect with a token, the
 * webhook it registers, linking a group with an invite code, a reply sent with its own token, branding, and disconnect.
 * Only Telegram is stubbed (a fake api.telegram.org); the routes, the database and the encryption are real.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  baUser,
  baSession,
  users,
  orgs,
  spaces,
  spaceMembers,
  monitoredMessages,
  channels,
  channelHealth,
  platformConnections,
} from '../db/index.js';
import { decryptSecret } from '../lib/secrets.js';
import { createInviteSession } from '../services/telegram-connector.js';
import { dispatchReply } from '../services/reply-dispatcher.js';

vi.stubEnv('APP_URL', 'https://api.example.com');

const EMAIL = `vitest-tg-flow-${Date.now()}@example.com`;
const PASSWORD = 'Test!Password1234';
const BOT_TOKEN = '999111:E2E-OWN-BOT-TOKEN';
const SECRET_HEADER = 'x-telegram-bot-api-secret-token';
const GROUP_ID = '-1001234567';

let cookie = '';
let userId = '';
let orgId = '';
let connectionId = '';
let webhookSecret = '';
let webhookFails = false;
const telegramCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
const otherCalls: string[] = [];

const reply = (payload: Record<string, unknown>) => ({
  ok: true,
  status: 200,
  json: async () => payload,
  text: async () => JSON.stringify(payload),
});

function fakeTelegram(input: unknown, init?: RequestInit) {
  const url = String(input);
  if (!url.startsWith('https://api.telegram.org/')) {
    otherCalls.push(url);
    return Promise.resolve(reply({}));
  }
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  telegramCalls.push({ url, body });
  if (url.includes('botbad/')) return Promise.resolve(reply({ ok: false, description: 'Unauthorized' }));
  if (url.endsWith('/getMe')) return Promise.resolve(reply({ ok: true, result: { id: 999111, username: 'E2EBot' } }));
  if (url.endsWith('/setWebhook') && webhookFails) {
    return Promise.resolve(reply({ ok: false, description: 'Bad Request: HTTPS url must be provided' }));
  }
  return Promise.resolve(reply({ ok: true, result: { message_id: 1 } }));
}

vi.stubGlobal('fetch', vi.fn(fakeTelegram));

const callsTo = (suffix: string) => telegramCalls.filter((c) => c.url.endsWith(suffix));

function api(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );
}
const asUser = (method: string, path: string, body?: unknown) => api(method, path, body, { Cookie: cookie });
const toWebhook = (id: string, secret: string | undefined, update: unknown) =>
  api('POST', `/webhooks/telegram/${id}`, update, secret === undefined ? {} : { [SECRET_HEADER]: secret });

const groupMessage = (text: string, chatId = GROUP_ID) => ({
  message: {
    message_id: 41,
    chat: { id: Number(chatId), title: 'Partners', type: 'supergroup' },
    from: { id: 7, first_name: 'Pat', last_name: 'Partner' },
    text,
  },
});

async function connectionRow() {
  return getDb().query.platformConnections.findFirst({ where: eq(platformConnections.id, connectionId) });
}

beforeAll(async () => {
  const signUp = await api('POST', '/api/auth/sign-up/email', { email: EMAIL, password: PASSWORD, name: 'TG Flow' });
  expect(signUp.status, 'sign-up must succeed').toBe(200);
  userId = ((await signUp.json()) as { user: { id: string } }).user.id;
  const token = (signUp.headers.get('set-cookie') ?? '').match(/better-auth\.session_token=([^;,\s]+)/)?.[1] ?? '';
  cookie = `better-auth.session_token=${token}`;

  const db = getDb();
  orgId = (await db.query.users.findFirst({ where: eq(users.id, userId) }))?.orgId ?? '';
  await db.update(orgs).set({ plan: 'scale' }).where(eq(orgs.id, orgId));
  telegramCalls.length = 0;
  otherCalls.length = 0;
});

async function deleteChannelsOf(orgId: string) {
  const db = getDb();
  const owned = db.select({ id: channels.id }).from(channels).where(eq(channels.orgId, orgId));
  await db.delete(channelHealth).where(inArray(channelHealth.channelId, owned));
  await db.delete(channels).where(eq(channels.orgId, orgId));
}

afterAll(async () => {
  if (!userId) return;
  const db = getDb();
  if (orgId) {
    await db.delete(monitoredMessages).where(eq(monitoredMessages.orgId, orgId));
    await deleteChannelsOf(orgId);
    await db.delete(platformConnections).where(eq(platformConnections.orgId, orgId));
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, userId));
    await db.delete(spaces).where(eq(spaces.orgId, orgId));
    await db.delete(users).where(eq(users.orgId, orgId));
    await db.delete(orgs).where(eq(orgs.id, orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, userId));
  await db.delete(baUser).where(eq(baUser.id, userId));
});

describe('connecting an own bot', () => {
  it('refuses a token Telegram does not accept, and saves nothing', async () => {
    const res = await asUser('POST', '/api/connectors/telegram/connect-custom-bot', { botToken: 'bad' });
    expect(res.status).toBe(400);
    const rows = await getDb().query.platformConnections.findMany({ where: eq(platformConnections.orgId, orgId) });
    expect(rows).toHaveLength(0);
  });

  it('removes the connection when Telegram refuses the webhook (a non-HTTPS address, for instance)', async () => {
    webhookFails = true;
    const res = await asUser('POST', '/api/connectors/telegram/connect-custom-bot', { botToken: BOT_TOKEN });
    webhookFails = false;
    expect(res.status).toBe(502);
    const rows = await getDb().query.platformConnections.findMany({ where: eq(platformConnections.orgId, orgId) });
    expect(rows).toHaveLength(0);
  });

  it('connects, and registers the bot webhook with its own secret', async () => {
    telegramCalls.length = 0;
    const res = await asUser('POST', '/api/connectors/telegram/connect-custom-bot', { botToken: BOT_TOKEN });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { connectionId: string; botUsername: string };
    expect(body.botUsername).toBe('E2EBot');
    connectionId = body.connectionId;
    expect(JSON.stringify(body)).not.toContain(BOT_TOKEN);

    const [set] = callsTo('/setWebhook');
    expect(set?.url).toBe(`https://api.telegram.org/bot${BOT_TOKEN}/setWebhook`);
    expect(set?.body['url']).toBe(`https://api.example.com/webhooks/telegram/${connectionId}`);
    expect(set?.body['allowed_updates']).toEqual(['message', 'channel_post', 'my_chat_member', 'callback_query']);
    webhookSecret = String(set?.body['secret_token']);
    expect(webhookSecret.length).toBeGreaterThanOrEqual(16);
  });

  it('saves the token and the webhook secret encrypted, in the shape the worker reads', async () => {
    const meta = ((await connectionRow())?.meta ?? {}) as Record<string, unknown>;
    expect(meta['sharedBot']).toBe(false);
    expect(meta['token']).not.toBe(BOT_TOKEN);
    expect(decryptSecret(String(meta['token']))).toBe(BOT_TOKEN);
    expect(meta['webhookSecret']).not.toBe(webhookSecret);
    expect(decryptSecret(String(meta['webhookSecret']))).toBe(webhookSecret);
  });

  it('does not return the token or the secret from the connections list', async () => {
    const res = await asUser('GET', '/api/connectors/telegram/connections');
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).toContain(connectionId);
    const meta = ((await connectionRow())?.meta ?? {}) as Record<string, string>;
    for (const secret of [BOT_TOKEN, webhookSecret, meta['token'], meta['webhookSecret']]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe('the bot webhook', () => {
  it('rejects a request with no secret, a wrong secret, or an unknown connection', async () => {
    expect((await toWebhook(connectionId, undefined, groupMessage('hi'))).status).toBe(401);
    expect((await toWebhook(connectionId, 'wrong-secret', groupMessage('hi'))).status).toBe(401);
    expect((await toWebhook('11111111-1111-4111-8111-111111111111', webhookSecret, groupMessage('hi'))).status).toBe(
      401,
    );
    expect((await toWebhook('not-a-uuid', webhookSecret, groupMessage('hi'))).status).toBe(401);
  });

  it('names the organisation’s own bot in the invite link', async () => {
    const res = await asUser('POST', '/api/connectors/telegram/invite', { audiences: ['Partners'] });
    const invite = (await res.json()) as { code: string; botUsername: string; startgroupLink: string };
    expect(invite.botUsername).toBe('E2EBot');
    expect(invite.startgroupLink).toBe(`https://t.me/E2EBot?startgroup=${invite.code}`);

    telegramCalls.length = 0;
    const linked = await toWebhook(connectionId, webhookSecret, groupMessage(`/start ${invite.code}`));
    expect(linked.status).toBe(200);

    const rows = await getDb().query.channels.findMany({ where: eq(channels.orgId, orgId) });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ externalId: GROUP_ID, platform: 'telegram', platformConnectionId: connectionId });

    const sent = callsTo('/sendMessage');
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((c) => c.url === `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`)).toBe(true);
  });

  it('ignores an invite code that belongs to another organisation', async () => {
    const foreign = createInviteSession('00000000-0000-4000-8000-000000000000', null, null);
    const before = await getDb().query.channels.findMany({ where: eq(channels.orgId, orgId) });
    const res = await toWebhook(connectionId, webhookSecret, groupMessage(`/start ${foreign}`, '-1009999999'));
    expect(res.status).toBe(200);
    const after = await getDb().query.channels.findMany({ where: eq(channels.orgId, orgId) });
    expect(after).toHaveLength(before.length);
  });

  it('links nothing when the bot is only added to a group', async () => {
    const before = await getDb().query.channels.findMany({ where: eq(channels.orgId, orgId) });
    const added = {
      my_chat_member: {
        chat: { id: -1008888888, title: 'Added only', type: 'supergroup' },
        new_chat_member: { status: 'member', user: { id: 999111, is_bot: true } },
      },
    };
    expect((await toWebhook(connectionId, webhookSecret, added)).status).toBe(200);
    const after = await getDb().query.channels.findMany({ where: eq(channels.orgId, orgId) });
    expect(after).toHaveLength(before.length);
  });

  it('accepts an ordinary group message without calling anything but Telegram and the notification email', async () => {
    otherCalls.length = 0;
    const res = await toWebhook(connectionId, webhookSecret, groupMessage('Is the service down?'));
    expect(res.status).toBe(200);
    expect(otherCalls.filter((url) => !url.startsWith('https://api.resend.com/'))).toEqual([]);
  });
});

describe('sending and branding with the own bot', () => {
  it('replies to a partner with the bot’s own token', async () => {
    const db = getDb();
    const channel = await db.query.channels.findFirst({ where: eq(channels.orgId, orgId) });
    const [msg] = await db
      .insert(monitoredMessages)
      .values({
        orgId,
        channelId: channel!.id,
        senderId: '7',
        senderName: 'Pat Partner',
        body: 'Is the service down?',
        classification: 'question',
        confidence: 80,
        status: 'open',
        priority: 'normal',
        receivedAt: new Date(),
      })
      .returning();
    telegramCalls.length = 0;
    await expect(dispatchReply(db, msg!.id, orgId, 'We are looking into it.')).resolves.toEqual({
      sent: true,
      platform: 'telegram',
    });
    const [sent] = callsTo('/sendMessage');
    expect(sent?.url).toBe(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`);
    expect(sent?.body['chat_id']).toBe(GROUP_ID);
  });

  it('renames only its own bot, with its own token', async () => {
    telegramCalls.length = 0;
    const res = await asUser('PATCH', '/api/connectors/telegram/branding', { displayName: 'Acme Ops', aboutText: 'x' });
    expect(res.status).toBe(200);
    const branding = telegramCalls.filter((c) => /\/setMy(Name|Description|ShortDescription)$/.test(c.url));
    expect(branding.length).toBeGreaterThan(0);
    expect(branding.every((c) => c.url.startsWith(`https://api.telegram.org/bot${BOT_TOKEN}/`))).toBe(true);
  });
});

describe('disconnecting', () => {
  const connect = (botToken: string) => asUser('POST', '/api/connectors/telegram/connect-custom-bot', { botToken });
  const channelCount = async () => (await getDb().query.channels.findMany({ where: eq(channels.orgId, orgId) })).length;

  it('removes the webhook and the token but keeps the connection and its groups', async () => {
    telegramCalls.length = 0;
    const res = await asUser('DELETE', `/api/connectors/telegram/connections/${connectionId}`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { groupsKept: boolean }).groupsKept).toBe(true);
    expect(callsTo('/deleteWebhook')[0]?.url).toBe(`https://api.telegram.org/bot${BOT_TOKEN}/deleteWebhook`);

    const meta = ((await connectionRow())?.meta ?? {}) as Record<string, unknown>;
    expect(meta['sharedBot']).toBe(true);
    for (const key of ['token', 'webhookSecret', 'customBotToken']) expect(meta[key]).toBeUndefined();
    expect(await channelCount()).toBe(1);
    expect((await toWebhook(connectionId, webhookSecret, groupMessage('hi'))).status).toBe(401);
  });

  it('says plainly that a connection on the ChannelOps bot has no bot of its own to disconnect', async () => {
    const res = await asUser('DELETE', `/api/connectors/telegram/connections/${connectionId}`);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('ChannelOps bot');
  });

  it('connecting another bot adds a second connection and leaves the first one and its groups alone', async () => {
    telegramCalls.length = 0;
    const res = await connect('999222:SECOND-OWN-TOKEN');
    expect(res.status).toBe(201);
    const newId = ((await res.json()) as { connectionId: string }).connectionId;
    expect(newId).not.toBe(connectionId);
    expect(await channelCount()).toBe(1);
    const secret = String(callsTo('/setWebhook')[0]?.body['secret_token']);
    expect(secret).not.toBe(webhookSecret);
    expect((await toWebhook(newId, secret, groupMessage('hi'))).status).toBe(200);
    connectionId = newId;
    webhookSecret = secret;
  });

  it('deletes the connection when it has no groups', async () => {
    const db = getDb();
    await db.delete(monitoredMessages).where(eq(monitoredMessages.orgId, orgId));
    await deleteChannelsOf(orgId);
    const res = await asUser('DELETE', `/api/connectors/telegram/connections/${connectionId}`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { groupsKept: boolean }).groupsKept).toBe(false);
    expect(await connectionRow()).toBeUndefined();
    expect((await toWebhook(connectionId, webhookSecret, groupMessage('hi'))).status).toBe(401);
  });
});
