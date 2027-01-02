import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHmac } from 'node:crypto';

const listConnections = vi.hoisted(() => vi.fn());
const findChannel = vi.hoisted(() => vi.fn());
const extendSession = vi.hoisted(() => vi.fn());
const listWaiting = vi.hoisted(() => vi.fn());
const markDelivery = vi.hoisted(() => vi.fn());
const updateTemplate = vi.hoisted(() => vi.fn());
const ingest = vi.hoisted(() => vi.fn());
const enqueue = vi.hoisted(() => vi.fn());

vi.mock('../repositories/platform-connections.js', () => ({ listWhatsAppConnectionsNamedAcrossOrgs: listConnections }));
vi.mock('../repositories/channels.js', () => ({ findChannelByExternalId: findChannel }));
vi.mock('../repositories/whatsapp.js', () => ({
  extendWhatsappSession: extendSession,
  listWaitingDeliveries: listWaiting,
  markDeliveryByMessageIdAcrossOrgs: markDelivery,
  updateTemplateStatusByMetaIdAcrossOrgs: updateTemplate,
}));
vi.mock('../services/monitoring.js', () => ({ ingestMessage: ingest }));
vi.mock('../queues.js', () => ({ channelDispatchQueue: { add: enqueue } }));
vi.mock('../lib/secrets.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
  encryptSecret: (s: string) => s,
}));

const { handleWhatsAppWebhook } = await import('../services/whatsapp-webhook.js');

const PLATFORM = 'platform-secret';
const sign = (secret: string, body: string) => 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
const db = {} as never;

const connA = {
  id: 'conn-a',
  orgId: 'org-a',
  meta: { phoneNumberId: 'P-A', wabaId: '111', appSecret: 'enc:secret-a' },
};
const connB = {
  id: 'conn-b',
  orgId: 'org-b',
  meta: { phoneNumberId: 'P-B', wabaId: '222', appSecret: 'enc:secret-b' },
};
const connPlain = { id: 'conn-p', orgId: 'org-p', meta: { phoneNumberId: 'P-P', wabaId: '333' } };

const change = (phoneNumberId: string, value: Record<string, unknown>) => ({
  id: 'entry',
  changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneNumberId }, ...value } }],
});
const body = (...entries: unknown[]) => JSON.stringify({ entry: entries });
const inbound = (type = 'text') => ({
  messages: [{ type, from: '447700900001', id: 'wamid.IN', text: { body: 'hi' } }],
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('WHATSAPP_APP_SECRET', PLATFORM);
  listConnections.mockResolvedValue([connA, connB, connPlain]);
  findChannel.mockResolvedValue(undefined);
  listWaiting.mockResolvedValue([]);
});

describe('signature', () => {
  it('is refused with 503 when no secret exists at all', async () => {
    vi.stubEnv('WHATSAPP_APP_SECRET', '');
    listConnections.mockResolvedValue([connPlain]);
    const b = body(change('P-P', inbound()));
    expect(await handleWhatsAppWebhook(db, b, sign(PLATFORM, b))).toMatchObject({ ok: false, status: 503 });
  });

  it('is refused with 401 when it matches no secret', async () => {
    const b = body(change('P-A', inbound()));
    expect(await handleWhatsAppWebhook(db, b, sign('wrong', b))).toMatchObject({ ok: false, status: 401 });
    expect(ingest).not.toHaveBeenCalled();
  });

  it('accepts a delivery signed with the customer’s own App Secret', async () => {
    const b = body(change('P-A', inbound()));
    expect(await handleWhatsAppWebhook(db, b, sign('secret-a', b))).toEqual({ ok: true });
    expect(ingest).toHaveBeenCalledTimes(1);
  });

  it('accepts a delivery signed with the platform secret for a connection without its own', async () => {
    const b = body(change('P-P', inbound()));
    expect(await handleWhatsAppWebhook(db, b, sign(PLATFORM, b))).toEqual({ ok: true });
    expect(ingest).toHaveBeenCalledTimes(1);
  });

  it('acts only on the connection whose secret signed it, when a body names two', async () => {
    const b = body(change('P-A', inbound()), change('P-B', inbound()));
    expect(await handleWhatsAppWebhook(db, b, sign('secret-a', b))).toEqual({ ok: true });
    expect(ingest).toHaveBeenCalledTimes(1);
    expect(ingest.mock.calls[0]![1]).toMatchObject({ orgId: 'org-a' });
  });

  it('answers 400 for a body that is not JSON, before any connection is read', async () => {
    expect(await handleWhatsAppWebhook(db, 'nope', sign(PLATFORM, 'nope'))).toMatchObject({ ok: false, status: 400 });
    expect(listConnections).not.toHaveBeenCalled();
  });

  it('reads only the connections the body names, so an unsigned body cannot make it decrypt every secret', async () => {
    const b = body(change('P-A', inbound()), { id: '222', changes: [] });
    await handleWhatsAppWebhook(db, b, sign('wrong', b));
    expect(listConnections).toHaveBeenCalledWith(db, { phoneNumberIds: ['P-A'], wabaIds: ['entry', '222'] });
  });
});

describe('statuses', () => {
  const statusBody = (status: string, extra: Record<string, unknown> = {}) =>
    body(change('P-A', { statuses: [{ id: 'wamid.OUT', status, timestamp: '1798800000', ...extra }] }));
  const run = (b: string) => handleWhatsAppWebhook(db, b, sign('secret-a', b));

  it('marks a delivery delivered and then read', async () => {
    await run(statusBody('delivered'));
    await run(statusBody('read'));
    expect(markDelivery.mock.calls.map((c) => [c[1], c[2].status])).toEqual([
      ['wamid.OUT', 'delivered'],
      ['wamid.OUT', 'read'],
    ]);
    expect(markDelivery.mock.calls[0]![2].at).toEqual(new Date(1798800000 * 1000));
  });

  it('fails a delivery with a plain reason from Meta’s error code', async () => {
    await run(statusBody('failed', { errors: [{ code: 131026 }] }));
    expect(markDelivery.mock.calls[0]![2]).toMatchObject({
      status: 'failed',
      reason: 'This number cannot receive WhatsApp messages.',
    });
  });

  it('limits the change to the organisation of the connection that signed it', async () => {
    await run(statusBody('read'));
    expect(markDelivery.mock.calls[0]![3]).toBe('org-a');
  });

  it('ignores a status it does not track and one with no message id', async () => {
    await run(statusBody('sent'));
    await run(body(change('P-A', { statuses: [{ status: 'read' }] })));
    expect(markDelivery).not.toHaveBeenCalled();
  });
});

describe('replies', () => {
  const run = (b: string) => handleWhatsAppWebhook(db, b, sign('secret-a', b));
  const channel = { id: 'ch-1', orgId: 'org-a', env: 'live' };

  it('opens the 24 hour window and queues every waiting announcement, newest first, one second apart', async () => {
    findChannel.mockResolvedValueOnce(channel);
    listWaiting.mockResolvedValue([{ announcementId: 'ann-2' }, { announcementId: 'ann-1' }]);
    const before = Date.now();
    await run(body(change('P-A', inbound())));
    const expiry = extendSession.mock.calls[0]![2] as Date;
    expect(extendSession.mock.calls[0]![1]).toBe('ch-1');
    expect(expiry.getTime() - before).toBeGreaterThanOrEqual(24 * 3600 * 1000 - 1000);
    expect(enqueue.mock.calls.map((c) => [c[1].announcementId, c[2].delay])).toEqual([
      ['ann-2', 0],
      ['ann-1', 1000],
    ]);
    expect(enqueue.mock.calls[0]![1]).toMatchObject({
      channelId: 'ch-1',
      env: 'live',
      manual: true,
      resume: 'waiting',
    });
  });

  it('queues the same job id for a repeated delivery, so Meta’s retry does not send twice', async () => {
    findChannel.mockResolvedValue(channel);
    listWaiting.mockResolvedValue([{ announcementId: 'ann-1' }]);
    await run(body(change('P-A', inbound())));
    await run(body(change('P-A', inbound())));
    expect(enqueue.mock.calls[0]![2].jobId).toBe(enqueue.mock.calls[1]![2].jobId);
  });

  it('counts a reply of any kind, not only text', async () => {
    findChannel.mockResolvedValueOnce(channel);
    listWaiting.mockResolvedValue([{ announcementId: 'ann-1' }]);
    await run(body(change('P-A', inbound('button'))));
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(ingest).not.toHaveBeenCalled();
  });

  it('finds the channel whether the number arrives with or without the plus', async () => {
    findChannel.mockResolvedValueOnce(undefined).mockResolvedValueOnce(channel);
    await run(body(change('P-A', inbound())));
    expect(findChannel.mock.calls.map((c) => c[3])).toEqual(['447700900001', '+447700900001']);
    expect(extendSession).toHaveBeenCalledTimes(1);
  });

  it('queues nothing for a person who is not a channel of the organisation', async () => {
    await run(body(change('P-A', inbound())));
    expect(enqueue).not.toHaveBeenCalled();
    expect(ingest).toHaveBeenCalledTimes(1);
  });

  it('still reads the old payload shape that names the number at the top of the change', async () => {
    const b = body({ id: 'entry', changes: [{ field: 'messages', value: { phone_number_id: 'P-A', ...inbound() } }] });
    await run(b);
    expect(ingest).toHaveBeenCalledTimes(1);
  });
});

describe('template status updates', () => {
  const b = body({
    id: '111',
    changes: [
      { field: 'message_template_status_update', value: { message_template_id: 'T1', event: 'REJECTED', reason: 'X' } },
    ],
  });

  it('applies the new status when signed by the account’s own secret', async () => {
    await handleWhatsAppWebhook(db, b, sign('secret-a', b));
    expect(updateTemplate).toHaveBeenCalledWith(db, 'T1', 'REJECTED', 'X', 'org-a');
  });

  it('ignores it when signed by another customer’s secret', async () => {
    await handleWhatsAppWebhook(db, b, sign('secret-b', b));
    expect(updateTemplate).not.toHaveBeenCalled();
  });
});
