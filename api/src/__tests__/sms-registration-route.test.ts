import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { chain } from './helpers/db-chain.js';
import { decryptSecret, encryptSecret } from '../lib/encrypt.js';

const select = vi.fn();
const insert = vi.fn();
const update = vi.fn();
const pauseTrial = vi.fn();
let orgRole: string | null = 'org_admin';

vi.mock('../database.js', () => ({ getDb: () => ({ select, insert, update }) }));
vi.mock('../lib/trial-pause.js', () => ({ pauseTrial }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    c.set('orgRole', orgRole);
    await next();
  },
}));

const { smsRegistrationRoute } = await import('../routes/sms-registration.js');
const send = (method: string, path: string, body?: unknown) =>
  smsRegistrationRoute.request(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
const setOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'set')?.[1][0];
const valuesOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'values')?.[1][0];
const twilio = (ok: boolean, data: Record<string, unknown>) =>
  vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 400, json: async () => data });
const brand = {
  legalName: 'Acme Inc',
  ein: '12-3456789',
  brandType: 'STANDARD',
  vertical: 'TECHNOLOGY',
  websiteUrl: 'https://acme.com',
};
const campaign = {
  useCase: 'MIXED',
  description: 'Updates for partners',
  sampleMessage1: 'Hello',
  sampleMessage2: 'World',
};

beforeEach(() => {
  vi.resetAllMocks();
  orgRole = 'org_admin';
  vi.stubEnv('BYOK_ENCRYPTION_KEY', 'test-key');
  vi.stubEnv('TWILIO_ACCOUNT_SID', 'AC1');
  vi.stubEnv('TWILIO_AUTH_TOKEN', 'tok');
  vi.stubEnv('TWILIO_MESSAGING_SERVICE_SID', 'MG1');
  pauseTrial.mockResolvedValue(undefined);
  insert.mockImplementation(() => chain(undefined).builder);
  update.mockImplementation(() => chain(undefined).builder);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe('GET /', () => {
  it('reports unregistered until a registration exists, then returns it', async () => {
    select.mockReturnValueOnce(chain([]).builder);
    expect(await (await send('GET', '/')).json()).toEqual({
      brandStatus: 'unregistered',
      campaignStatus: 'unregistered',
    });
    select.mockReturnValueOnce(chain([{ orgId: 'org-1', brandStatus: 'approved' }]).builder);
    expect(await (await send('GET', '/')).json()).toEqual({ orgId: 'org-1', brandStatus: 'approved', einLast4: null });
  });

  it('never returns the EIN, only its last four digits, and any member may read the status', async () => {
    orgRole = null;
    select.mockReturnValueOnce(
      chain([{ orgId: 'org-1', brandStatus: 'pending', ein: encryptSecret('12-3456789') }]).builder,
    );
    const body = (await (await send('GET', '/')).json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty('ein');
    expect(body['einLast4']).toBe('6789');
    select.mockReturnValueOnce(chain([{ orgId: 'org-1', brandStatus: 'pending', ein: '12-3456789' }]).builder);
    const legacy = (await (await send('GET', '/')).json()) as Record<string, unknown>;
    expect(legacy).not.toHaveProperty('ein');
    expect(legacy['einLast4']).toBe('6789');
  });
});

describe('who may register', () => {
  it.each([
    ['/brand', brand],
    ['/brand/check', undefined],
    ['/campaign', campaign],
    ['/campaign/check', undefined],
  ])('POST %s is for Org Owners and Org Admins only and touches nothing for a member', async (path, json) => {
    orgRole = null;
    const fetchMock = twilio(true, {});
    vi.stubGlobal('fetch', fetchMock);
    const res = await send('POST', path, json);
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(pauseTrial).not.toHaveBeenCalled();
  });

  it('lets the Org Owner submit a brand', async () => {
    orgRole = 'org_owner';
    select.mockReturnValueOnce(chain([{ id: 'org-1', slug: 'acme', emailDomain: null }]).builder);
    vi.stubGlobal('fetch', twilio(true, { sid: 'BU1' }));
    expect((await send('POST', '/brand', brand)).status).toBe(200);
  });
});

describe('POST /brand', () => {
  it('answers 503 and does not call Twilio when secure storage is not set up', async () => {
    vi.stubEnv('BYOK_ENCRYPTION_KEY', '');
    select.mockReturnValueOnce(chain([{ id: 'org-1', slug: 'acme', emailDomain: null }]).builder);
    const fetchMock = twilio(true, { sid: 'BU1' });
    vi.stubGlobal('fetch', fetchMock);
    const res = await send('POST', '/brand', brand);
    expect(res.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('needs Twilio configured and an organisation', async () => {
    vi.stubEnv('TWILIO_AUTH_TOKEN', '');
    expect((await send('POST', '/brand', brand)).status).toBe(503);
    vi.stubEnv('TWILIO_AUTH_TOKEN', 'tok');
    select.mockReturnValueOnce(chain([]).builder);
    expect((await send('POST', '/brand', brand)).status).toBe(404);
    expect((await send('POST', '/brand', { ...brand, ein: '123' })).status).toBe(400);
  });

  it('registers the brand with Twilio, pauses the trial and saves the registration', async () => {
    select.mockReturnValueOnce(chain([{ id: 'org-1', slug: 'acme', emailDomain: null }]).builder);
    const fetchMock = twilio(true, { sid: 'BU123' });
    vi.stubGlobal('fetch', fetchMock);
    const { builder, calls } = chain(undefined);
    insert.mockReturnValueOnce(builder);
    expect(await (await send('POST', '/brand', brand)).json()).toEqual({ ok: true, brandSid: 'BU123' });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://trusthub.twilio.com/v1/CustomerProfiles');
    expect(String(fetchMock.mock.calls[0]?.[1].body)).toContain('Email=acme%40example.com');
    expect(pauseTrial).toHaveBeenCalledWith(expect.anything(), 'org-1', '10dlc_registration_pending');
    expect(valuesOf(calls)).toMatchObject({ orgId: 'org-1', brandSid: 'BU123', brandStatus: 'pending' });
    const savedEin = (valuesOf(calls) as { ein: string }).ein;
    expect(savedEin).not.toContain('12-3456789');
    expect(decryptSecret(savedEin)).toBe('12-3456789');
    expect(calls.some(([m]) => m === 'onConflictDoUpdate')).toBe(true);
  });

  it("passes on Twilio's refusal as 422 and saves nothing, and answers 500 if the call itself fails", async () => {
    select.mockReturnValue(chain([{ id: 'org-1', slug: 'acme' }]).builder);
    vi.stubGlobal('fetch', twilio(false, { message: 'Bad EIN' }));
    const res = await send('POST', '/brand', brand);
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: string }).error).toBe('Bad EIN');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network')));
    expect((await send('POST', '/brand', brand)).status).toBe(500);
    expect(insert).not.toHaveBeenCalled();
  });
});

describe('POST /brand/check', () => {
  it('404s until a brand was submitted', async () => {
    select.mockReturnValueOnce(chain([{ orgId: 'org-1' }]).builder);
    expect((await send('POST', '/brand/check')).status).toBe(404);
  });

  it.each([
    ['approved', 'approved', null],
    ['in-review', 'pending', null],
    ['rejected', 'failed', 'Missing EIN'],
  ])('maps Twilio status %s to %s and saves it', async (raw, mapped, reason) => {
    select.mockReturnValueOnce(chain([{ brandSid: 'BU1' }]).builder);
    vi.stubGlobal('fetch', twilio(true, { status: raw, errors: [{ message: 'Missing EIN' }] }));
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect(await (await send('POST', '/brand/check')).json()).toEqual({
      brandStatus: mapped,
      brandFailureReason: reason,
    });
    expect(setOf(calls)).toMatchObject({
      brandStatus: mapped,
      brandFailureReason: reason,
      lastCheckedAt: expect.any(Date),
    });
  });
});

describe('POST /campaign', () => {
  it('needs Twilio and a messaging service, a submitted and approved brand', async () => {
    select.mockReturnValue(chain([{ brandSid: null }]).builder);
    expect((await send('POST', '/campaign', campaign)).status).toBe(400);
    select.mockReturnValue(chain([{ brandSid: 'BU1', brandStatus: 'pending' }]).builder);
    expect((await send('POST', '/campaign', campaign)).status).toBe(400);
    vi.stubEnv('TWILIO_MESSAGING_SERVICE_SID', '');
    expect((await send('POST', '/campaign', campaign)).status).toBe(503);
    vi.stubEnv('TWILIO_AUTH_TOKEN', '');
    expect((await send('POST', '/campaign', campaign)).status).toBe(503);
    expect(update).not.toHaveBeenCalled();
  });

  it('submits the campaign with both sample messages and saves it', async () => {
    select.mockReturnValueOnce(chain([{ brandSid: 'BU1', brandStatus: 'approved' }]).builder);
    const fetchMock = twilio(true, { sid: 'QE9' });
    vi.stubGlobal('fetch', fetchMock);
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect(await (await send('POST', '/campaign', campaign)).json()).toEqual({ ok: true, campaignSid: 'QE9' });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://messaging.twilio.com/v1/Services/MG1/Compliance/Usa2p');
    const body = new URLSearchParams(String(fetchMock.mock.calls[0]?.[1].body));
    expect(body.getAll('MessageSamples')).toEqual(['Hello', 'World']);
    expect(setOf(calls)).toMatchObject({ campaignSid: 'QE9', campaignStatus: 'pending', useCase: 'MIXED' });
  });
});

describe('POST /campaign/check', () => {
  it('404s until a campaign was submitted, 503 without the messaging service', async () => {
    select.mockReturnValueOnce(chain([{ campaignSid: null }]).builder);
    expect((await send('POST', '/campaign/check')).status).toBe(404);
    select.mockReturnValueOnce(chain([{ campaignSid: 'QE9' }]).builder);
    vi.stubEnv('TWILIO_MESSAGING_SERVICE_SID', '');
    expect((await send('POST', '/campaign/check')).status).toBe(503);
  });

  it('maps the campaign status and saves it', async () => {
    select.mockReturnValueOnce(chain([{ campaignSid: 'QE9' }]).builder);
    vi.stubGlobal('fetch', twilio(true, { campaign_status: 'REJECTED', errors: [{ message: 'Bad samples' }] }));
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect(await (await send('POST', '/campaign/check')).json()).toEqual({
      campaignStatus: 'failed',
      campaignFailureReason: 'Bad samples',
    });
    expect(setOf(calls)).toMatchObject({ campaignStatus: 'failed', campaignFailureReason: 'Bad samples' });
  });
});
