import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'node:crypto';
import { Hono } from 'hono';

const ingestMessage = vi.fn();
const addStopBlock = vi.fn();
const listConnections = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (_c: unknown, next: () => Promise<void>) => next(),
}));
vi.mock('../services/monitoring.js', () => ({ ingestMessage }));
vi.mock('../repositories/block-list.js', () => ({ addStopBlock }));
vi.mock('../lib/secrets.js', () => ({
  decryptSecret: (s: string) => s.replace('enc:', ''),
  encryptSecret: (s: string) => s,
}));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listConnectionsForPlatformAcrossOrgs: listConnections,
}));

const { smsRoute } = await import('../routes/connectors/sms.js');
const app = new Hono().route('/api/connectors/sms', smsRoute);

const URL_ = 'https://api.example.test/api/connectors/sms/webhook';
const signed = (params: Record<string, string>, token = 'auth-token') => {
  const data = Object.keys(params)
    .sort()
    .map((k) => k + params[k])
    .join('');
  return createHmac('sha1', token)
    .update(URL_ + data)
    .digest('base64');
};
const post = (params: Record<string, string>, signature?: string) =>
  app.request('/api/connectors/sms/webhook', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(signature ? { 'x-twilio-signature': signature } : {}),
    },
    body: new URLSearchParams(params).toString(),
  });
const inbound = { Body: 'Yes done', From: '+15551230000', To: '+15005550006', MessageSid: 'SM1' };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('APP_URL', 'https://api.example.test');
  listConnections.mockResolvedValue([
    { id: 'c-1', orgId: 'org-1', meta: { fromNumber: '+15005550006', token: 'enc:auth-token' } },
  ]);
  ingestMessage.mockResolvedValue(undefined);
  addStopBlock.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe('inbound SMS webhook', () => {
  it('stores a reply that carries a valid signature', async () => {
    const res = await post(inbound, signed(inbound));
    expect(res.status).toBe(200);
    expect(ingestMessage.mock.calls[0]?.[1]).toMatchObject({ orgId: 'org-1', platform: 'sms', body: 'Yes done' });
  });

  it('adds the sender to the block list on STOP when the signature is valid', async () => {
    const stop = { ...inbound, Body: 'STOP' };
    await post(stop, signed(stop));
    expect(addStopBlock).toHaveBeenCalledWith(expect.anything(), 'org-1', '+15551230000');
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('ignores a message with a wrong signature', async () => {
    await post(inbound, signed(inbound, 'someone-elses-token'));
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('ignores a message with no signature, so a forged reply is not stored', async () => {
    await post(inbound);
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('ignores a forged STOP with no signature, so nobody can unsubscribe someone else', async () => {
    await post({ ...inbound, Body: 'STOP' });
    expect(addStopBlock).not.toHaveBeenCalled();
  });

  it('ignores a message to a number whose connection has no token to check against', async () => {
    listConnections.mockResolvedValueOnce([{ id: 'c-1', orgId: 'org-1', meta: { fromNumber: '+15005550006' } }]);
    await post(inbound, 'anything');
    expect(ingestMessage).not.toHaveBeenCalled();
  });

  it('answers Twilio with empty TwiML for a number nobody owns', async () => {
    const other = { ...inbound, To: '+15000000000' };
    const res = await post(other, signed(other));
    expect(await res.text()).toBe('<Response></Response>');
    expect(ingestMessage).not.toHaveBeenCalled();
  });
});
