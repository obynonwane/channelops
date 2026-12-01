import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'node:crypto';

const findFirst = vi.fn();
const inserts: { table: unknown; values: unknown; conflictIgnored: boolean }[] = [];

function insertChain(table: unknown) {
  return {
    values: (values: unknown) => {
      const record = { table, values, conflictIgnored: false };
      inserts.push(record);
      return Object.assign(Promise.resolve(), {
        onConflictDoNothing: () => {
          record.conflictIgnored = true;
          return Object.assign(Promise.resolve(), { returning: () => Promise.resolve([]) });
        },
      });
    },
  };
}

vi.mock('../database.js', () => ({
  getDb: () => ({ query: { channels: { findFirst } }, insert: (table: unknown) => insertChain(table) }),
}));

const { resendWebhookRoute } = await import('../routes/resend-webhook.js');
const { emailBounces, blockList } = await import('../db/index.js');

const bounce = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: 'email.bounced',
    data: { to: ['partner@example.com'], bounce: { type: 'Permanent', code: '550' }, ...extra },
  });
const send = (body: string, headers: Record<string, string> = {}) =>
  resendWebhookRoute.request('/resend', { method: 'POST', body, headers });

beforeEach(() => {
  vi.clearAllMocks();
  inserts.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe('POST /webhooks/resend', () => {
  it('records a hard bounce and blocks the address for the matching channel owner', async () => {
    findFirst.mockResolvedValueOnce({ id: 'ch-1', orgId: 'org-1' });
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
    findFirst.mockResolvedValueOnce({ id: 'ch-1', orgId: 'org-1' });
    await send(bounce({ bounce: { type: 'Transient' } }));
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.values).toMatchObject({ bounceType: 'soft' });
  });

  it('acknowledges events that are not bounces, and bounces for an address no channel uses, storing nothing', async () => {
    expect((await send(JSON.stringify({ type: 'email.delivered', data: {} }))).status).toBe(200);
    findFirst.mockResolvedValueOnce(undefined);
    expect((await send(bounce())).status).toBe(200);
    expect(inserts).toHaveLength(0);
  });

  it('rejects a body that is not JSON', async () => {
    expect((await send('not json')).status).toBe(400);
  });

  describe('with a signing secret configured', () => {
    const sign = (id: string, ts: string, body: string) =>
      `v1,${createHmac('sha256', 'whsec').update(`${id}.${ts}.${body}`).digest('base64')}`;

    it('rejects a request without signature headers or with a wrong signature, storing nothing', async () => {
      vi.stubEnv('RESEND_WEBHOOK_SECRET', 'whsec');
      expect((await send(bounce())).status).toBe(401);
      const wrong = await send(bounce(), { 'svix-id': 'i', 'svix-timestamp': '1', 'svix-signature': 'v1,nope' });
      expect(wrong.status).toBe(401);
      expect(inserts).toHaveLength(0);
    });

    it('accepts a correctly signed request', async () => {
      vi.stubEnv('RESEND_WEBHOOK_SECRET', 'whsec');
      findFirst.mockResolvedValueOnce({ id: 'ch-1', orgId: 'org-1' });
      const body = bounce();
      const res = await send(body, {
        'svix-id': 'msg_1',
        'svix-timestamp': '1700000000',
        'svix-signature': sign('msg_1', '1700000000', body),
      });
      expect(res.status).toBe(200);
      expect(inserts).toHaveLength(2);
    });
  });
});
