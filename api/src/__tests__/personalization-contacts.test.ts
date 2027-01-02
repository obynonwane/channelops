import { graphApiBase } from '../lib/whatsapp-graph.js';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const q = {
  partners: { findFirst: vi.fn() },
  designatedContacts: { findFirst: vi.fn(), findMany: vi.fn() },
};
const select = vi.fn();
const insert = vi.fn();
const update = vi.fn();
const del = vi.fn();

vi.mock('../lib/space-access.js', () => ({
  callerOf: () => ({ orgId: 'org-1', userId: 'user-1', orgRole: 'org_owner' }),
  canSeeSpace: async () => true,
  canOperateSpace: async () => true,
}));
vi.mock('../database.js', () => ({ getDb: () => ({ query: q, select, insert, update, delete: del }) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));

const { personalizationRoute } = await import('../routes/personalization.js');
const app = new Hono().route('/api/personalization', personalizationRoute);
const send = (method: string, path: string, body?: unknown) =>
  app.request(`/api/personalization${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
const setOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'set')?.[1][0];
const valuesOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'values')?.[1][0];

const ownPartner = { id: 'p-1', orgId: 'org-1', name: 'Acme' };

beforeEach(() => {
  vi.resetAllMocks();
  q.partners.findFirst.mockResolvedValue(ownPartner);
  insert.mockImplementation(() => chain([{ id: 'x' }]).builder);
  update.mockImplementation(() => chain([{ id: 'x' }]).builder);
  del.mockImplementation(() => chain(undefined).builder);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("a partner outside the caller's organisation", () => {
  it.each([
    ['GET', '/partners/p-1/custom-fields'],
    ['PUT', '/partners/p-1/custom-fields/f-1', { value: 'x' }],
    ['GET', '/partners/p-1/designated-contacts'],
    ['POST', '/partners/p-1/designated-contacts', { name: 'Jo' }],
    ['PUT', '/partners/p-1/designated-contacts/c-1', { name: 'Jo' }],
    ['DELETE', '/partners/p-1/designated-contacts/c-1'],
    ['POST', '/partners/p-1/designated-contacts/c-1/verify'],
  ] as [string, string, unknown?][])('%s %s answers 404 and changes nothing', async (method, path, body) => {
    q.partners.findFirst.mockResolvedValue(undefined);
    expect((await send(method, path, body)).status).toBe(404);
    expect(insert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });
});

describe('custom field values', () => {
  it("lists a partner's values with their field definitions", async () => {
    select.mockReturnValueOnce(
      chain([{ id: 'v-1', fieldDefId: 'f-1', value: 'gold', slug: 'tier', label: 'Tier' }]).builder,
    );
    expect(await (await send('GET', '/partners/p-1/custom-fields')).json()).toEqual({
      customFields: [{ id: 'v-1', fieldDefId: 'f-1', value: 'gold', slug: 'tier', label: 'Tier' }],
    });
  });

  it('saves a value, replacing an earlier one for the same field, and rejects a body that is not a string or null', async () => {
    expect((await send('PUT', '/partners/p-1/custom-fields/f-1', { value: 5 })).status).toBe(400);
    const { builder, calls } = chain([{ id: 'v-1', value: 'gold' }]);
    insert.mockReturnValueOnce(builder);
    expect(await (await send('PUT', '/partners/p-1/custom-fields/f-1', { value: 'gold' })).json()).toEqual({
      customField: { id: 'v-1', value: 'gold' },
    });
    expect(valuesOf(calls)).toMatchObject({ partnerId: 'p-1', fieldDefId: 'f-1', value: 'gold' });
    expect(calls.some(([m]) => m === 'onConflictDoUpdate')).toBe(true);
  });
});

describe('designated contacts', () => {
  it('lists them', async () => {
    q.designatedContacts.findMany.mockResolvedValueOnce([{ id: 'c-1', name: 'Jo', isPrimary: true }]);
    expect(await (await send('GET', '/partners/p-1/designated-contacts')).json()).toEqual({
      contacts: [{ id: 'c-1', name: 'Jo', isPrimary: true }],
    });
  });

  it("creates one, clearing the partner's current primary only when the new one is primary", async () => {
    expect((await send('POST', '/partners/p-1/designated-contacts', { name: '' })).status).toBe(400);
    const plain = chain([{ id: 'c-1' }]);
    insert.mockReturnValueOnce(plain.builder);
    expect((await send('POST', '/partners/p-1/designated-contacts', { name: 'Jo', email: 'jo@x.com' })).status).toBe(
      201,
    );
    expect(update).not.toHaveBeenCalled();
    expect(valuesOf(plain.calls)).toEqual({ partnerId: 'p-1', name: 'Jo', email: 'jo@x.com', isPrimary: false });

    const cleared = chain(undefined);
    update.mockReturnValueOnce(cleared.builder);
    expect((await send('POST', '/partners/p-1/designated-contacts', { name: 'Sam', isPrimary: true })).status).toBe(
      201,
    );
    expect(setOf(cleared.calls)).toEqual({ isPrimary: false });
  });

  it('changes one, 404 when it does not exist for this partner', async () => {
    const changed = chain([{ id: 'c-1', name: 'Jo2' }]);
    update.mockReturnValueOnce(changed.builder);
    expect(
      await (await send('PUT', '/partners/p-1/designated-contacts/c-1', { name: 'Jo2', phone: '+1415' })).json(),
    ).toEqual({
      contact: { id: 'c-1', name: 'Jo2' },
    });
    expect(setOf(changed.calls)).toEqual({ name: 'Jo2', phone: '+1415', isPrimary: false });
    update.mockReturnValueOnce(chain([]).builder);
    expect((await send('PUT', '/partners/p-1/designated-contacts/c-9', { name: 'X' })).status).toBe(404);
  });

  it('removes one', async () => {
    expect(await (await send('DELETE', '/partners/p-1/designated-contacts/c-1')).json()).toEqual({ ok: true });
    expect(del).toHaveBeenCalledTimes(1);
  });
});

describe('verifying a contact', () => {
  const verify = () => send('POST', '/partners/p-1/designated-contacts/c-1/verify');

  it("404s when the contact is not this partner's", async () => {
    q.designatedContacts.findFirst.mockResolvedValueOnce(undefined);
    expect((await verify()).status).toBe(404);
  });

  it('sends a WhatsApp, SMS or email ping when the platform is configured, and still reports ok when it is not', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'sent' }) });
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('WHATSAPP_VERIFICATION_BOT_TOKEN', 'wa');
    vi.stubEnv('WHATSAPP_VERIFICATION_PHONE_NUMBER_ID', 'num');
    q.designatedContacts.findFirst.mockResolvedValueOnce({ platform: 'whatsapp', phone: '+1415' });
    expect(await (await verify()).json()).toEqual({ ok: true, method: 'whatsapp_sms', to: '+1415' });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${graphApiBase()}/num/messages`);

    vi.stubEnv('TWILIO_ACCOUNT_SID', 'AC1');
    vi.stubEnv('TWILIO_AUTH_TOKEN', 't');
    vi.stubEnv('TWILIO_FROM_NUMBER', '+1999');
    q.designatedContacts.findFirst.mockResolvedValueOnce({ platform: 'sms', phone: '+1415' });
    expect(await (await verify()).json()).toEqual({ ok: true, method: 'sms', to: '+1415' });
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json');

    vi.stubEnv('EMAIL_PROVIDER', 'resend');
    vi.stubEnv('RESEND_API_KEY', 'r');
    q.designatedContacts.findFirst.mockResolvedValueOnce({ platform: 'email', email: 'jo@x.com' });
    expect(await (await verify()).json()).toEqual({ ok: true, method: 'email', to: 'jo@x.com' });
    expect(fetchMock.mock.calls[2]?.[0]).toBe('https://api.resend.com/emails');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    vi.stubEnv('RESEND_API_KEY', '');
    fetchMock.mockClear();
    q.designatedContacts.findFirst.mockResolvedValueOnce({ platform: 'email', email: 'jo@x.com' });
    expect((await verify()).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('still answers ok when the email provider refuses the verification email', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429, text: async () => 'rate limited' }));
    vi.stubEnv('EMAIL_PROVIDER', 'resend');
    vi.stubEnv('RESEND_API_KEY', 'r');
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    q.designatedContacts.findFirst.mockResolvedValueOnce({ platform: 'email', email: 'jo@x.com' });
    expect(await (await verify()).json()).toEqual({ ok: true, method: 'email', to: 'jo@x.com' });
  });

  it('answers 400 for a contact with no usable way to reach them', async () => {
    q.designatedContacts.findFirst.mockResolvedValueOnce({ platform: 'slack' });
    expect((await verify()).status).toBe(400);
  });
});
