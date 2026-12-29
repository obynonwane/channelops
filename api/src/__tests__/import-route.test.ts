import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const select = vi.fn();
const insert = vi.fn();
const spaceFindFirst = vi.fn();
vi.mock('../lib/space-access.js', () => ({
  callerOf: () => ({ orgId: 'org-1', userId: 'user-1', orgRole: 'org_owner' }),
  canSeeSpace: async () => true,
  canOperateSpace: async () => true,
}));
vi.mock('../database.js', () => ({
  getDb: () => ({ select, insert, query: { spaces: { findFirst: spaceFindFirst } } }),
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));

vi.mock('../services/audiences.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAudiences: async (_db: unknown, _org: unknown, _user: unknown, names: string[]) =>
    names.map((name) => ({ id: 'aud-1', name })),
}));
let definitions: { id: string; slug: string }[] = [];
const saved: { partnerId: string; fieldDefId: string; value: string | null }[] = [];
vi.mock('../repositories/merge-fields.js', () => ({ readFieldDefinitions: async () => definitions }));
vi.mock('../repositories/personalization.js', () => ({
  upsertPartnerCustomField: async (_db: unknown, partnerId: string, fieldDefId: string, value: string | null) => {
    saved.push({ partnerId, fieldDefId, value });
  },
}));
vi.mock('../repositories/channels.js', () => ({
  insertChannelIfNew: async (_db: unknown, data: Record<string, unknown>, audienceIds: string[]) => {
    const { channels } = await import('../db/index.js');
    const record = { table: channels, values: { ...data, env: 'live' }, audienceIds };
    const error = failOn?.(record) ?? null;
    inserts.push(record);
    if (error) throw error;
    return true;
  },
}));

const { importRoute } = await import('../routes/import.js');
const { partners, channels } = await import('../db/index.js');
const app = new Hono().route('/api/import', importRoute);

type Insert = { table: unknown; values: Record<string, unknown>; audienceIds?: string[] };
const inserts: Insert[] = [];
let partnerResult: unknown[] = [{ id: 'p-1' }];
let failOn: ((i: Insert) => Error | null) | null = null;

function upload(path: string, csv: string | null) {
  const form = new FormData();
  if (csv !== null) form.append('file', new File([csv], 'x.csv', { type: 'text/csv' }));
  form.append('audiences', 'Partners');
  form.append('consentConfirmed', 'true');
  return app.request(`/api/import/s-1${path}`, { method: 'POST', body: form });
}
const json = (path: string, body: unknown) =>
  app.request(`/api/import/s-1${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audiences: ['Partners'], consentConfirmed: true, ...(body as object) }),
  });
const connection = (platform: string) => select.mockReturnValueOnce(chain([{ id: `conn-${platform}` }]).builder);
const noConnection = () => select.mockReturnValueOnce(chain([]).builder);

beforeEach(() => {
  vi.resetAllMocks();
  inserts.length = 0;
  saved.length = 0;
  definitions = [];
  partnerResult = [{ id: 'p-1' }];
  failOn = null;
  spaceFindFirst.mockResolvedValue({ id: 's-1', orgId: 'org-1' });
  insert.mockImplementation((table: unknown) => ({
    values: (values: Record<string, unknown>) => {
      const record = { table, values };
      const error = failOn?.(record) ?? null;
      inserts.push(record);
      const result = table === partners ? partnerResult : [{ id: 'new-row' }];
      const builder = {
        onConflictDoNothing: () => builder,
        returning: () => (error ? Promise.reject(error) : Promise.resolve(result)),
        then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
          (error ? Promise.reject(error) : Promise.resolve(result)).then(resolve, reject),
      };
      return builder;
    },
  }));
});

describe('partners CSV', () => {
  it('needs a multipart file with a name column', async () => {
    expect((await app.request('/api/import/s-1/partners', { method: 'POST', body: 'x' })).status).toBe(400);
    expect((await upload('/partners', null)).status).toBe(400);
    expect((await upload('/partners', 'email\na@b.com')).status).toBe(422);
  });

  it('imports each row with email, phone and tags, skipping rows without a name', async () => {
    const csv = 'Name,Email,Phone,Tags\nAcme,a@acme.com,+1415,"west;enterprise"\n,skipme@x.com,,\nBeta,,,';
    const res = await upload('/partners', csv);
    expect(await res.json()).toEqual({ imported: 2, skipped: 1, errors: [] });
    expect(inserts[0]?.values).toEqual({
      orgId: 'org-1',
      spaceId: 's-1',
      name: 'Acme',
      meta: { contactEmail: 'a@acme.com', phone: '+1415', tags: ['west', 'enterprise'] },
    });
    expect(inserts[1]?.values).toMatchObject({ name: 'Beta', meta: {} });
  });

  it('reports a row that fails by its line number and carries on', async () => {
    failOn = (i) => (i.values['name'] === 'Bad' ? new Error('boom') : null);
    const res = await upload('/partners', 'name\nOk\nBad\nAlso ok');
    expect(await res.json()).toEqual({ imported: 2, skipped: 1, errors: ['Row 3: boom'] });
  });
});

describe('email and SMS channel CSV', () => {
  it('needs the right column and an existing connection', async () => {
    expect((await upload('/email-channels', 'name\nx')).status).toBe(422);
    expect((await upload('/sms-channels', 'name\nx')).status).toBe(422);
    noConnection();
    expect((await upload('/email-channels', 'email\na@b.com')).status).toBe(400);
    noConnection();
    expect((await upload('/sms-channels', 'phone_number\n4155550100')).status).toBe(400);
    expect(inserts).toHaveLength(0);
  });

  it('creates a partner and an email channel per valid row, skipping addresses without @', async () => {
    connection('email');
    const res = await upload(
      '/email-channels',
      'name,email,partner_name\nJo,jo@acme.com,Acme\nNo,not-an-email,\nSam,sam@beta.io,',
    );
    expect(await res.json()).toEqual({ imported: 2, skipped: 1, errors: [], unusedColumns: [] });
    expect(inserts.map((i) => i.table)).toEqual([partners, channels, partners, channels]);
    expect(inserts[0]?.values).toEqual({ orgId: 'org-1', spaceId: 's-1', name: 'Acme' });
    expect(inserts[1]?.values).toEqual({
      orgId: 'org-1',
      platformConnectionId: 'conn-email',
      partnerId: 'p-1',
      platform: 'email',
      externalId: 'jo@acme.com',
      name: 'Jo',
      env: 'live',
      spaceId: 's-1',
      assignedBy: 'user-1',
      consentBy: 'user-1',
    });
    expect(inserts[2]?.values).toMatchObject({ name: 'Sam' }); // partner name defaults to the channel name
  });

  it('saves columns that match a saved field of the Space and reports the ones that match nothing', async () => {
    connection('email');
    definitions = [{ id: 'def-1', slug: 'Renewal_Date' }];
    const res = await upload(
      '/email-channels',
      'name,email,RENEWAL_DATE,Region\nJo,jo@acme.com,2027-01-05,EMEA\nSam,sam@beta.io,,APAC',
    );
    expect(await res.json()).toMatchObject({ imported: 2, unusedColumns: ['region'] });
    expect(saved).toEqual([{ partnerId: 'p-1', fieldDefId: 'def-1', value: '2027-01-05' }]);
  });

  it('saves matched columns of an SMS import too', async () => {
    connection('sms');
    definitions = [{ id: 'def-2', slug: 'plan' }];
    const res = await upload('/sms-channels', 'name,phone_number,plan\nJo,4155550100,gold');
    expect(await res.json()).toMatchObject({ imported: 1, unusedColumns: [] });
    expect(saved).toEqual([{ partnerId: 'p-1', fieldDefId: 'def-2', value: 'gold' }]);
  });

  it('creates the channel without a partner when the partner already exists', async () => {
    connection('email');
    partnerResult = [];
    await upload('/email-channels', 'email\na@b.com');
    expect(inserts[1]?.values).not.toHaveProperty('partnerId');
  });

  it('normalises phone numbers to E.164 and reports invalid ones', async () => {
    connection('sms');
    const res = await upload('/sms-channels', 'name,phone_number\nA,(415) 555-0100\nB,12\nC,14155550101');
    expect(await res.json()).toEqual({
      imported: 2,
      skipped: 1,
      errors: ['Row 3: invalid phone "12"'],
      unusedColumns: [],
    });
    expect(inserts.filter((i) => i.table === channels).map((i) => i.values['externalId'])).toEqual([
      '+14155550100',
      '+14155550101',
    ]);
    expect(inserts[1]?.values).toMatchObject({ platform: 'sms', platformConnectionId: 'conn-sms' });
  });
});

describe('a CSV upload without an audience', () => {
  it.each(['/email-channels', '/sms-channels'])('refuses %s and imports nothing', async (path) => {
    const form = new FormData();
    form.append('file', new File(['email,phone_number\na@b.com,4155550100'], 'x.csv', { type: 'text/csv' }));
    const res = await app.request(`/api/import/s-1${path}`, { method: 'POST', body: form });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Pick an audience for this channel.' });
    expect(inserts).toHaveLength(0);
  });
});

describe('contacts JSON', () => {
  it('imports email contacts lowercased, with names from the address, and needs an email connection', async () => {
    noConnection();
    expect((await json('/email-contacts', { contacts: [{ email: 'A@B.com' }] })).status).toBe(400);
    connection('email');
    const res = await json('/email-contacts', { contacts: [{ email: 'Dana@Acme.COM' }] });
    expect(res.status).toBe(200);
    expect(inserts.find((i) => i.table === channels)?.values).toMatchObject({
      externalId: 'dana@acme.com',
      name: 'dana',
      platform: 'email',
    });
  });

  it('refuses an empty or over-long contact list and bad addresses', async () => {
    expect((await json('/email-contacts', { contacts: [] })).status).toBe(400);
    expect((await json('/email-contacts', { contacts: [{ email: 'nope' }] })).status).toBe(400);
    expect((await json('/sms-contacts', { contacts: [{ phone: '123' }] })).status).toBe(400);
  });

  it('imports SMS contacts, reporting invalid numbers with the contact number', async () => {
    connection('sms');
    const res = await json('/sms-contacts', { contacts: [{ phone: '4155550100', name: 'Jo' }, { phone: 'abcdefgh' }] });
    expect(await res.json()).toEqual({
      imported: 1,
      skipped: 1,
      errors: ['Contact 2: invalid phone number "abcdefgh"'],
    });
  });
});

describe('templates', () => {
  it('serves a CSV template for each type and 404s for others', async () => {
    const res = await app.request('/api/import/templates/partners');
    expect(res.headers.get('content-type')).toBe('text/csv');
    expect(res.headers.get('content-disposition')).toContain('partners-template.csv');
    expect(await res.text()).toContain('name,email,phone,tags');
    expect((await app.request('/api/import/templates/nope')).status).toBe(404);
  });
});

describe("a space that is not in the caller's organisation", () => {
  it.each(['/partners', '/email-channels', '/sms-channels'])('refuses %s, importing nothing', async (path) => {
    spaceFindFirst.mockResolvedValueOnce(undefined);
    expect((await upload(path, 'name,email,phone_number\nA,a@b.com,4155550100')).status).toBe(404);
    expect(inserts).toHaveLength(0);
    expect(select).not.toHaveBeenCalled();
  });

  it.each([
    ['/email-contacts', { contacts: [{ email: 'a@b.com' }] }],
    ['/sms-contacts', { contacts: [{ phone: '4155550100' }] }],
  ])('refuses %s, importing nothing', async (path, body) => {
    spaceFindFirst.mockResolvedValueOnce(undefined);
    expect((await json(path, body)).status).toBe(404);
    expect(inserts).toHaveLength(0);
  });
});

describe('no channel limit', () => {
  it('imports every email contact', async () => {
    connection('email');
    const contacts = Array.from({ length: 3 }, (_, i) => ({ email: `c${i}@example.com` }));
    const res = await json('/email-contacts', { contacts });
    expect(await res.json()).toEqual({ imported: 3, skipped: 0, errors: [] });
    expect(inserts.filter((i) => i.table === channels)).toHaveLength(3);
  });

  it('imports every row of a CSV channel import', async () => {
    connection('sms');
    const sms = await upload('/sms-channels', 'name,phone_number\nA,+14155550100\nB,+14155550101');
    expect(await sms.json()).toMatchObject({ imported: 2, skipped: 0 });
  });
});
