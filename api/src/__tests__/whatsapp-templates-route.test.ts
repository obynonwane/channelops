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
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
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
    fetchMock.mockResolvedValueOnce({ json: async () => ({ id: 'meta-9', status: 'PENDING' }) });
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

  it('still stores the template when Meta cannot be reached', async () => {
    fetchMock.mockRejectedValueOnce(new Error('down'));
    expect((await json('POST', '/w/conn-1/templates', body)).status).toBe(201);
    expect(valuesOf(0)).toMatchObject({ status: 'PENDING', templateId: undefined });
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

  it('answers 502 when Meta fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('down'));
    expect((await json('POST', '/w/conn-1/templates/sync')).status).toBe(502);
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
