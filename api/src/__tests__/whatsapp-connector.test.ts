import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

// ─── Mock DB ─────────────────────────────────────────────────────────────────

const mockFindFirst = vi.fn();
const mockFindMany = vi.fn();
const mockUpdate = vi.fn();
const mockInsert = vi.fn();
const mockOnConflictDoUpdate = vi.fn();
const mockWhere = vi.fn();
const mockSet = vi.fn();
const mockValues = vi.fn();

const dbMock = {
  query: {
    platformConnections: { findFirst: mockFindFirst, findMany: mockFindMany },
    channels: { findFirst: mockFindFirst },
    whatsappTemplates: { findMany: mockFindMany },
  },
  update: vi.fn(() => ({ set: mockSet })),
  insert: vi.fn(() => ({ values: mockValues })),
};
mockSet.mockReturnValue({ where: mockWhere });
mockWhere.mockResolvedValue([]);
mockValues.mockReturnValue({ onConflictDoUpdate: mockOnConflictDoUpdate });
mockOnConflictDoUpdate.mockResolvedValue([]);

vi.mock('../database.js', () => ({
  getDb: () => dbMock,
}));

// ─── Mock crypto / encrypt ────────────────────────────────────────────────────

vi.mock('../db/index.js', async () => {
  const actual = await vi.importActual<typeof import('../db/index.js')>('../db/index.js');
  return {
    ...actual,
    decryptSecret: (s: string) => `decrypted:${s}`,
    encryptSecret: (s: string) => `encrypted:${s}`,
  };
});

const mockPauseTrial = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../lib/trial-pause.js', () => ({ pauseTrial: mockPauseTrial }));
const mockIngestMessage = vi.hoisted(() => vi.fn());
vi.mock('../services/monitoring.js', () => ({ ingestMessage: mockIngestMessage }));
vi.mock('../services/audiences.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveAddRequest: async () => ({
    ok: true,
    placement: { spaceId: 'space-1', assignedBy: 'user-1', audienceIds: ['aud-1'] },
  }),
  resolveAudienceChoice: async () => ({
    ok: true,
    choice: { ids: ['aud-1'], byChannel: new Map<string, string[]>(), spaceId: 'space-1', assignedBy: 'user-1' },
  }),
}));
const mockAddNumber = vi.hoisted(() => vi.fn().mockResolvedValue({ connectionId: 'conn-1', channelId: 'ch-1' }));
const mockUpdateAccess = vi.hoisted(() => vi.fn());
vi.mock('../services/whatsapp-connector.js', () => ({
  addWhatsAppNumber: mockAddNumber,
  updateWhatsAppAccess: mockUpdateAccess,
}));

vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
}));

vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('orgRole', 'org_admin');
    c.set('session', { userId: 'u1', orgId: 'org-1' });
    await next();
  }),
}));

// ─── Mock fetch ───────────────────────────────────────────────────────────────

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

// ─── Import routes ────────────────────────────────────────────────────────────

import { whatsappRoute } from '../routes/connectors/whatsapp.js';

function makeApp() {
  const app = new Hono();
  app.route('/api/whatsapp', whatsappRoute);
  return app;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('WhatsApp webhook — GET verification', () => {
  it('returns 403 when token missing', async () => {
    process.env['WHATSAPP_VERIFY_TOKEN'] = 'my-token';
    const app = makeApp();
    const res = await app.request(
      '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc123',
    );
    expect(res.status).toBe(403);
  });

  it('echoes challenge when token matches', async () => {
    process.env['WHATSAPP_VERIFY_TOKEN'] = 'my-token';
    const app = makeApp();
    const res = await app.request(
      '/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=my-token&hub.challenge=abc123',
    );
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toBe('abc123');
  });
});

describe('WhatsApp webhook — POST inbound', () => {
  const inboundPayload = JSON.stringify({
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              phone_number_id: 'pnid-1',
              messages: [{ type: 'text', text: { body: 'Hello' }, from: '+447700900001', id: 'msg-1' }],
            },
          },
        ],
      },
    ],
  });

  const APP_SECRET = 'webhook-app-secret';
  const signed = async (body: string) => {
    const { createHmac } = await import('node:crypto');
    return {
      'Content-Type': 'application/json',
      'x-hub-signature-256': 'sha256=' + createHmac('sha256', APP_SECRET).update(body).digest('hex'),
    };
  };

  beforeEach(() => {
    mockIngestMessage.mockReset();
    mockIngestMessage.mockResolvedValue(undefined);
    process.env['WHATSAPP_APP_SECRET'] = APP_SECRET;
    mockFindMany.mockResolvedValue([
      {
        id: 'conn-1',
        orgId: 'org-1',
        platform: 'whatsapp',
        meta: { phoneNumberId: 'pnid-1', token: 'tok' },
      },
    ]);
    mockFindFirst.mockResolvedValue(null); // no channel yet
  });

  it('returns ok:true for valid inbound message', async () => {
    const app = makeApp();
    const res = await app.request('/api/whatsapp/webhook', {
      method: 'POST',
      headers: await signed(inboundPayload),
      body: inboundPayload,
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json['ok']).toBe(true);
  });

  it('refuses every delivery while WHATSAPP_APP_SECRET is not set, so an unsigned message cannot be forged', async () => {
    delete process.env['WHATSAPP_APP_SECRET'];
    const app = makeApp();
    const res = await app.request('/api/whatsapp/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: inboundPayload,
    });
    expect(res.status).toBe(503);
    expect(mockIngestMessage).not.toHaveBeenCalled();
  });

  it('returns 401 when App Secret set and signature missing', async () => {
    process.env['WHATSAPP_APP_SECRET'] = 'secret';
    const app = makeApp();
    const res = await app.request('/api/whatsapp/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: inboundPayload,
    });
    expect(res.status).toBe(401);
    delete process.env['WHATSAPP_APP_SECRET'];
  });

  it('accepts correct HMAC signature', async () => {
    const { createHmac } = await import('node:crypto');
    const secret = 'mysecret';
    process.env['WHATSAPP_APP_SECRET'] = secret;
    const sig = 'sha256=' + createHmac('sha256', secret).update(inboundPayload).digest('hex');

    const app = makeApp();
    const res = await app.request('/api/whatsapp/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': sig },
      body: inboundPayload,
    });
    expect(res.status).toBe(200);
    delete process.env['WHATSAPP_APP_SECRET'];
  });

  it('handles template status update field gracefully', async () => {
    const templatePayload = JSON.stringify({
      entry: [
        {
          changes: [
            {
              field: 'message_template_status_update',
              value: { message_template_id: 'tmpl-1', event: 'APPROVED' },
            },
          ],
        },
      ],
    });

    const app = makeApp();
    const res = await app.request('/api/whatsapp/webhook', {
      method: 'POST',
      headers: await signed(templatePayload),
      body: templatePayload,
    });
    expect(res.status).toBe(200);
    expect(dbMock.update).toHaveBeenCalled();
  });
});

describe('WhatsApp connect route', () => {
  const connect = (extra: Record<string, unknown> = {}) =>
    makeApp().request('/api/whatsapp/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumberId: 'pnid',
        accessToken: 'tok',
        phoneNumber: '+44770090000',
        wabaId: '123456789012',
        audiences: ['Partners'],
        ...extra,
      }),
    });

  beforeEach(() => {
    mockPauseTrial.mockClear();
    mockAddNumber.mockClear();
  });

  it('returns 201 on success and does not pause the trial', async () => {
    expect((await connect()).status).toBe(201);
    expect(mockPauseTrial).not.toHaveBeenCalled();
  });

  it('passes the Business Account ID and the App Secret on', async () => {
    await connect({ appSecret: 'a-long-app-secret' });
    expect(mockAddNumber.mock.calls[0]![1]).toMatchObject({ wabaId: '123456789012', appSecret: 'a-long-app-secret' });
  });

  it('still connects without a Business Account ID, which the screen asks for and can add later', async () => {
    expect((await connect({ wabaId: undefined })).status).toBe(201);
  });

  it('refuses a Business Account ID that is not a number', async () => {
    expect((await connect({ wabaId: 'my-business' })).status).toBe(400);
    expect(mockAddNumber).not.toHaveBeenCalled();
  });

  it('answers 400 with Meta’s plain reason when the account cannot be verified', async () => {
    mockAddNumber.mockRejectedValueOnce(new Error('The Business Account ID could not be read.'));
    const res = await connect();
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe('The Business Account ID could not be read.');
  });
});

describe('WhatsApp connection access update', () => {
  const patch = (body: unknown) =>
    makeApp().request('/api/whatsapp/connections/conn-1', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('adds the Business Account ID to a connection made without one', async () => {
    mockUpdateAccess.mockResolvedValueOnce('updated');
    expect((await patch({ wabaId: '123456789012' })).status).toBe(200);
    expect(mockUpdateAccess.mock.calls[0]![1]).toMatchObject({ orgId: 'org-1', connectionId: 'conn-1' });
  });

  it('404s for a connection that is not the organisation’s', async () => {
    mockUpdateAccess.mockResolvedValueOnce('not_found');
    expect((await patch({ wabaId: '123456789012' })).status).toBe(404);
  });

  it('refuses an empty change', async () => {
    expect((await patch({})).status).toBe(400);
  });
});
