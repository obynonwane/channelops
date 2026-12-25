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

vi.mock('../lib/trial-pause.js', () => ({ pauseTrial: vi.fn().mockResolvedValue(undefined) }));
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
vi.mock('../services/whatsapp-connector.js', () => ({
  addWhatsAppNumber: vi.fn().mockResolvedValue({ connectionId: 'conn-1', channelId: 'ch-1' }),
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
  it('returns 201 on success', async () => {
    const app = makeApp();
    const res = await app.request('/api/whatsapp/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumberId: 'pnid',
        accessToken: 'tok',
        phoneNumber: '+44770090000',
        audiences: ['Partners'],
      }),
    });
    expect(res.status).toBe(201);
  });
});
