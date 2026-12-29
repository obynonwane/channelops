import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'node:crypto';

const findFirst = vi.fn();
const findMany = vi.fn();
const inserts: { table: unknown; values: unknown; conflictIgnored: boolean }[] = [];

function insertChain(table: unknown) {
  return {
    values: (values: unknown) => {
      const record = { table, values, conflictIgnored: false };
      inserts.push(record);
      return Object.assign(Promise.resolve(), {
        onConflictDoNothing: () => {
          record.conflictIgnored = true;
          return Object.assign(Promise.resolve(), { returning: () => Promise.resolve([{ id: 'row-1' }]) });
        },
      });
    },
  };
}

vi.mock('../database.js', () => {
  const db: Record<string, unknown> = {
    query: { channels: { findFirst, findMany } },
    insert: (table: unknown) => insertChain(table),
    transaction: (fn: (tx: unknown) => unknown) => fn(db),
  };
  return { getDb: () => db };
});

const { resendWebhookRoute } = await import('../routes/resend-webhook.js');
const { emailBounces, blockList } = await import('../db/index.js');

const bounce = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: 'email.bounced',
    data: { to: ['partner@example.com'], bounce: { type: 'Permanent', code: '550' }, ...extra },
  });
const sendRaw = (body: string, headers: Record<string, string> = {}) =>
  resendWebhookRoute.request('/resend', { method: 'POST', body, headers });
const sign = (id: string, ts: string, body: string) =>
  `v1,${createHmac('sha256', 'whsec').update(`${id}.${ts}.${body}`).digest('base64')}`;
/** Sends as Resend would: signed with the webhook secret. */
const send = (body: string) =>
  sendRaw(body, {
    'svix-id': 'msg_1',
    'svix-timestamp': '1700000000',
    'svix-signature': sign('msg_1', '1700000000', body),
  });
/** The channels that use the bounced address; the mocks answer both the first-match and the all-matches lookups. */
const givenChannels = (...rows: Array<{ id: string; orgId: string }>) => {
  findFirst.mockResolvedValue(rows[0]);
  findMany.mockResolvedValue(rows);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(1_700_000_000_000);
  vi.resetAllMocks();
  vi.stubEnv('RESEND_WEBHOOK_SECRET', 'whsec');
  givenChannels();
  inserts.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('POST /webhooks/resend', () => {
  it('keeps the sending domain and an event id for each recipient', async () => {
    givenChannels({ id: 'ch-1', orgId: 'org-1' });
    expect((await send(bounce({ from: 'Acme <News@Mail.Example.com>' }))).status).toBe(200);
    expect(inserts[0]).toMatchObject({
      table: emailBounces,
      values: { fromDomain: 'mail.example.com', eventId: expect.stringMatching(/:partner@example\.com$/) },
    });
  });

  it('records a hard bounce and blocks the address for the matching channel owner', async () => {
    givenChannels({ id: 'ch-1', orgId: 'org-1' });
    const res = await send(bounce());
    expect(res.status).toBe(200);
    expect(inserts).toHaveLength(2);
    expect(inserts[0]).toMatchObject({
      table: emailBounces,
      values: {
        orgId: 'org-1',
        channelId: 'ch-1',
        email: 'partner@example.com',
        bounceType: 'hard',
        bounceCode: '550',
      },
    });
    expect(inserts[1]).toMatchObject({
      table: blockList,
      values: { orgId: 'org-1', identifier: 'partner@example.com', platform: 'email', reason: 'bounce' },
      conflictIgnored: true,
    });
  });

  it('records a soft bounce without blocking the address', async () => {
    givenChannels({ id: 'ch-1', orgId: 'org-1' });
    await send(bounce({ bounce: { type: 'Transient' } }));
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.values).toMatchObject({ bounceType: 'soft' });
  });

  it('acknowledges events that are not bounces, and bounces for an address no channel uses, storing nothing', async () => {
    expect((await send(JSON.stringify({ type: 'email.delivered', data: {} }))).status).toBe(200);
    givenChannels();
    expect((await send(bounce())).status).toBe(200);
    expect(inserts).toHaveLength(0);
  });

  it('stores nothing when two organisations use the bounced address, since it cannot tell whose it is', async () => {
    givenChannels({ id: 'ch-1', orgId: 'org-1' }, { id: 'ch-2', orgId: 'org-2' });
    expect((await send(bounce())).status).toBe(200);
    expect(inserts).toHaveLength(0);
  });

  it('refuses every event while RESEND_WEBHOOK_SECRET is not set, so an unsigned bounce cannot block an address', async () => {
    vi.stubEnv('RESEND_WEBHOOK_SECRET', '');
    givenChannels({ id: 'ch-1', orgId: 'org-1' });
    expect((await sendRaw(bounce())).status).toBe(503);
    expect(inserts).toHaveLength(0);
  });

  it('rejects a body that is not JSON', async () => {
    expect((await send('not json')).status).toBe(400);
  });

  it('rejects a request without signature headers or with a wrong signature, storing nothing', async () => {
    givenChannels({ id: 'ch-1', orgId: 'org-1' });
    expect((await sendRaw(bounce())).status).toBe(401);
    const wrong = await sendRaw(bounce(), { 'svix-id': 'i', 'svix-timestamp': '1', 'svix-signature': 'v1,nope' });
    expect(wrong.status).toBe(401);
    expect(inserts).toHaveLength(0);
  });
});
