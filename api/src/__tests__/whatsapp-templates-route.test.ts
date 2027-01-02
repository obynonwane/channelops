import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const findConnection = vi.fn();
const findTemplates = vi.fn();
const findTemplate = vi.fn();
const insert = vi.fn();
const update = vi.fn();
const del = vi.fn();
const fetchMock = vi.fn();

vi.mock('../database.js', () => ({
  getDb: () => ({
    query: {
      platformConnections: { findFirst: findConnection },
      whatsappTemplates: { findMany: findTemplates, findFirst: findTemplate },
    },
    insert,
    update,
    delete: del,
  }),
}));
let orgRole = 'org_admin';
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('orgRole', orgRole);
    await next();
  },
}));
vi.mock('../lib/secrets.js', () => ({ decryptSecret: (s: string) => `dec:${s}`, encryptSecret: (s: string) => s }));

const { whatsappTemplatesRoute } = await import('../routes/whatsapp-templates.js');
const app = new Hono().route('/w', whatsappTemplatesRoute);
const json = (method: string, path: string, body?: unknown) =>
  app.request(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const connection = { id: 'conn-1', meta: { token: 'enc', wabaId: 'WABA1', phoneNumberId: 'P1' } };
let writes: ReturnType<typeof chain>[];

beforeEach(() => {
  vi.resetAllMocks();
  orgRole = 'org_admin';
  vi.stubGlobal('fetch', fetchMock);
  writes = [];
  const track = (result: unknown) => () => {
    const c = chain(result);
    writes.push(c);
    return c.builder;
  };
  insert.mockImplementation(track([{ id: 't-1' }]));
  update.mockImplementation(track([]));
  del.mockImplementation(track([]));
  findConnection.mockResolvedValue(connection);
  findTemplates.mockResolvedValue([]);
});
afterEach(() => vi.unstubAllGlobals());

const valuesOf = (i: number) => writes[i]!.calls.find(([m]) => m === 'values')![1][0];

describe('list', () => {
  it('returns the organisation’s templates for the connection', async () => {
    findTemplates.mockResolvedValueOnce([{ id: 't-1' }]);
    const res = await json('GET', '/w/conn-1/templates');
    expect(await res.json()).toEqual({ templates: [{ id: 't-1' }] });
  });
});

describe('submit', () => {
  const body = { name: 'order_ready', bodyText: 'Your order is ready', headerText: 'Hi', footerText: 'Bye' };

  it('404s when the connection is not the organisation’s WhatsApp connection', async () => {
    findConnection.mockResolvedValueOnce(undefined);
    expect((await json('POST', '/w/conn-1/templates', body)).status).toBe(404);
    expect(insert).not.toHaveBeenCalled();
  });

  it('rejects a template name with capitals', async () => {
    expect((await json('POST', '/w/conn-1/templates', { ...body, name: 'Order' })).status).toBe(400);
  });

  it('sends header, body and footer to Meta and stores the answer', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'meta-9', status: 'PENDING' }) });
    const res = await json('POST', '/w/conn-1/templates', body);
    expect(res.status).toBe(201);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toContain('/WABA1/message_templates');
    expect(init.headers.Authorization).toBe('Bearer dec:enc');
    expect(JSON.parse(init.body).components.map((c: { type: string }) => c.type)).toEqual(['HEADER', 'BODY', 'FOOTER']);
    expect(valuesOf(0)).toMatchObject({
      orgId: 'org-1',
      connectionId: 'conn-1',
      templateName: 'order_ready',
      templateId: 'meta-9',
      status: 'PENDING',
    });
  });

  it('stores nothing and says why when Meta refuses the template', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ error: { code: 100, message: 'Invalid parameter', error_user_msg: 'Body is too long' } }),
    });
    const res = await json('POST', '/w/conn-1/templates', body);
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: string }).error).toContain('Body is too long');
    expect(insert).not.toHaveBeenCalled();
  });

  it('says it in plain words, with no status code, when Meta gives no reason of its own', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({}) });
    const res = await json('POST', '/w/conn-1/templates', body);
    const { error } = (await res.json()) as { error: string };
    expect(error).toContain('refused the message');
    expect(error).not.toMatch(/\b400\b/);
  });

  it('stores nothing when Meta cannot be reached', async () => {
    fetchMock.mockRejectedValueOnce(new Error('down'));
    expect((await json('POST', '/w/conn-1/templates', body)).status).toBe(502);
    expect(insert).not.toHaveBeenCalled();
  });

  it('asks for the Business Account ID instead of storing a template Meta never saw', async () => {
    findConnection.mockResolvedValueOnce({ id: 'conn-1', meta: { token: 'enc' } });
    const res = await json('POST', '/w/conn-1/templates', body);
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('is refused for anyone who is not an Org Owner or Org Admin', async () => {
    orgRole = 'member';
    expect((await json('POST', '/w/conn-1/templates', body)).status).toBe(403);
    expect((await json('POST', '/w/conn-1/templates/notice')).status).toBe(403);
    expect((await json('POST', '/w/conn-1/templates/sync')).status).toBe(403);
    expect((await json('DELETE', '/w/conn-1/templates/t-1')).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('notice template', () => {
  it('submits the short notice as a utility template with example values', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'meta-n', status: 'PENDING' }) });
    const res = await json('POST', '/w/conn-1/templates/notice');
    expect(res.status).toBe(201);
    const sent = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(sent).toMatchObject({ name: 'channelops_announcement_notice', category: 'UTILITY', language: 'en_US' });
    expect(sent.components[0].text).toBe('New announcement from {{1}}: {{2}}. Reply to read it.');
    expect(sent.components[0].example.body_text[0]).toHaveLength(2);
    expect(valuesOf(0)).toMatchObject({ connectionId: 'conn-1', templateId: 'meta-n', category: 'UTILITY' });
  });

  it('returns the one already made instead of submitting it twice', async () => {
    findTemplate.mockResolvedValueOnce({ id: 't-9', status: 'APPROVED' });
    const res = await json('POST', '/w/conn-1/templates/notice');
    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('submits a new one when the old one was rejected', async () => {
    findTemplate.mockResolvedValueOnce({ id: 't-9', status: 'REJECTED' });
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 'meta-n2', status: 'PENDING' }) });
    expect((await json('POST', '/w/conn-1/templates/notice')).status).toBe(201);
    expect(del).toHaveBeenCalledTimes(1);
  });
});

describe('sync', () => {
  it('404s without a connection and 400s without a business account id', async () => {
    findConnection.mockResolvedValueOnce(undefined);
    expect((await json('POST', '/w/conn-1/templates/sync')).status).toBe(404);
    findConnection.mockResolvedValueOnce({ id: 'conn-1', meta: { token: 'enc' } });
    expect((await json('POST', '/w/conn-1/templates/sync')).status).toBe(400);
  });

  it('updates each template Meta reports', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: [
          { name: 'a', id: '1', status: 'APPROVED' },
          { name: 'b', id: '2' },
        ],
      }),
    });
    const res = await json('POST', '/w/conn-1/templates/sync');
    expect(await res.json()).toEqual({ synced: 2 });
    expect(update).toHaveBeenCalledTimes(2);
    expect(writes[0]!.calls.find(([m]) => m === 'set')![1][0]).toMatchObject({ status: 'APPROVED', templateId: '1' });
    expect(writes[1]!.calls.find(([m]) => m === 'set')![1][0]).toMatchObject({ status: 'PENDING', templateId: '2' });
  });

  it('answers 502 when Meta cannot be reached', async () => {
    fetchMock.mockRejectedValueOnce(new Error('down'));
    expect((await json('POST', '/w/conn-1/templates/sync')).status).toBe(502);
  });

  it('answers 502 with a plain reason when Meta refuses the access', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ error: { code: 190 } }) });
    const res = await json('POST', '/w/conn-1/templates/sync');
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: string }).error).toContain('Reconnect');
  });
});

describe('delete', () => {
  it('404s for a template that is not the organisation’s', async () => {
    findTemplate.mockResolvedValueOnce(undefined);
    expect((await json('DELETE', '/w/conn-1/templates/t-1')).status).toBe(404);
    expect(del).not.toHaveBeenCalled();
  });

  it('removes it at Meta on a best-effort basis, then locally', async () => {
    findTemplate.mockResolvedValueOnce({ id: 't-1', templateName: 'a', templateId: 'm1' });
    fetchMock.mockRejectedValueOnce(new Error('down'));
    const res = await json('DELETE', '/w/conn-1/templates/t-1');
    expect(res.status).toBe(200);
    expect(fetchMock.mock.calls[0]![1].method).toBe('DELETE');
    expect(del).toHaveBeenCalledTimes(1);
  });
});
