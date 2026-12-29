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

const { emailWebhookRoute } = await import('../routes/email-webhook.js');
const { emailBounces, blockList } = await import('../db/index.js');

const SECRET_BYTES = Buffer.from('a-signing-secret-of-some-length');
const REAL_SECRET = `whsec_${SECRET_BYTES.toString('base64')}`;

const bounce = (to: string[] = ['partner@example.com']) =>
  JSON.stringify({ type: 'email.bounced', data: { to, bounce: { type: 'Permanent', code: '550' } } });
const complaint = (to: string[] = ['partner@example.com']) =>
  JSON.stringify({ type: 'email.complained', data: { to } });

const now = () => String(Math.floor(Date.now() / 1000));
const signWith = (key: string | Buffer, id: string, ts: string, body: string) =>
  `v1,${createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64')}`;

function post(provider: string, body: string, headers: Record<string, string> = {}) {
  return emailWebhookRoute.request(`/email/${provider}`, { method: 'POST', body, headers });
}
function signed(body: string, opts: { key?: string | Buffer; ts?: string } = {}) {
  const ts = opts.ts ?? now();
  return post('resend', body, {
    'svix-id': 'msg_1',
    'svix-timestamp': ts,
    'svix-signature': signWith(opts.key ?? 'whsec', 'msg_1', ts, body),
  });
}
const givenChannels = (...rows: Array<{ id: string; orgId: string }>) => {
  findFirst.mockResolvedValue(rows[0]);
  findMany.mockResolvedValue(rows);
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('RESEND_WEBHOOK_SECRET', 'whsec');
  givenChannels();
  inserts.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe('POST /webhooks/email/:provider', () => {
  it('records a hard bounce and blocks the address, as the old route did', async () => {
    givenChannels({ id: 'ch-1', orgId: 'org-1' });
    expect((await signed(bounce())).status).toBe(200);
    expect(inserts).toHaveLength(2);
    expect(inserts[0]).toMatchObject({ table: emailBounces, values: { orgId: 'org-1', bounceType: 'hard' } });
    expect(inserts[1]).toMatchObject({ table: blockList, values: { reason: 'bounce' } });
  });

  it('records a complaint with its time and blocks the address', async () => {
    givenChannels({ id: 'ch-1', orgId: 'org-1' });
    expect((await signed(complaint())).status).toBe(200);
    expect(inserts).toHaveLength(2);
    expect(inserts[0]).toMatchObject({ table: emailBounces, values: { orgId: 'org-1', bounceType: 'complaint' } });
    expect(inserts[1]).toMatchObject({
      table: blockList,
      values: { orgId: 'org-1', identifier: 'partner@example.com', platform: 'email', reason: 'complaint' },
      conflictIgnored: true,
    });
  });

  it('ignores a complaint when two organisations use the address, since it cannot tell whose it is', async () => {
    givenChannels({ id: 'ch-1', orgId: 'org-1' }, { id: 'ch-2', orgId: 'org-2' });
    expect((await signed(complaint())).status).toBe(200);
    expect(inserts).toHaveLength(0);
  });

  it('ignores a complaint on a message with several recipients, since it does not say who complained', async () => {
    givenChannels({ id: 'ch-1', orgId: 'org-1' });
    expect((await signed(complaint(['a@example.com', 'b@example.com']))).status).toBe(200);
    expect(inserts).toHaveLength(0);
  });

  it('handles every recipient named in one event', async () => {
    givenChannels({ id: 'ch-1', orgId: 'org-1' });
    await signed(bounce(['a@example.com', 'b@example.com']));
    expect(inserts.filter((i) => i.table === emailBounces)).toHaveLength(2);
  });

  it('answers 404 for a provider that does not exist or has no webhook', async () => {
    expect((await post('nope', '{}')).status).toBe(404);
    expect((await post('smtp', '{}')).status).toBe(404);
  });

  it('answers 503 while the provider has no signing secret, and 401 for a wrong or missing signature', async () => {
    vi.stubEnv('RESEND_WEBHOOK_SECRET', '');
    expect((await post('resend', bounce())).status).toBe(503);
    vi.stubEnv('RESEND_WEBHOOK_SECRET', 'whsec');
    expect((await post('resend', bounce())).status).toBe(401);
    expect((await signed(bounce(), { key: 'another-secret' })).status).toBe(401);
    expect(inserts).toHaveLength(0);
  });

  it('rejects a body that is not JSON', async () => {
    expect((await signed('not json')).status).toBe(400);
  });

  it('accepts a secret in the form the provider shows it (whsec_ and base64) and signs with the decoded bytes', async () => {
    vi.stubEnv('RESEND_WEBHOOK_SECRET', REAL_SECRET);
    givenChannels({ id: 'ch-1', orgId: 'org-1' });
    expect((await signed(bounce(), { key: SECRET_BYTES })).status).toBe(200);
    expect(inserts).toHaveLength(2);
    inserts.length = 0;
    expect((await signed(bounce(), { key: REAL_SECRET })).status).toBe(401);
    expect(inserts).toHaveLength(0);
  });

  it('refuses a correctly signed message older than five minutes, and accepts one just inside', async () => {
    givenChannels({ id: 'ch-1', orgId: 'org-1' });
    const at = (secondsAgo: number) => String(Math.floor(Date.now() / 1000) - secondsAgo);
    expect((await signed(bounce(), { ts: at(301) })).status).toBe(401);
    expect(inserts).toHaveLength(0);
    expect((await signed(bounce(), { ts: at(290) })).status).toBe(200);
    expect(inserts.length).toBeGreaterThan(0);
  });

  it('refuses a timestamp that is not a number', async () => {
    expect((await signed(bounce(), { ts: 'soon' })).status).toBe(401);
  });
});
