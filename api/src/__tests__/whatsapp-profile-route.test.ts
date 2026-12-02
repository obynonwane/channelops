import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const getWhatsAppConnection = vi.fn();
const decryptSecret = vi.fn((s: string) => `decrypted:${s}`);

vi.mock('../repositories/platform-connections.js', () => ({ getWhatsAppConnection }));
vi.mock('../lib/secrets.js', () => ({ decryptSecret }));
vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: vi.fn(async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  }),
}));

const mockFetch = vi.fn();

async function buildApp() {
  const { whatsappProfileRoute } = await import('../routes/whatsapp-profile.js');
  const app = new Hono();
  app.route('/api/whatsapp', whatsappProfileRoute);
  return app;
}

describe('GET /api/whatsapp/:connectionId/profile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('looks the connection up for the caller organisation and answers 404 when it is not found', async () => {
    getWhatsAppConnection.mockResolvedValueOnce(undefined);
    const res = await (await buildApp()).request('/api/whatsapp/c1/profile');
    expect(res.status).toBe(404);
    expect(getWhatsAppConnection).toHaveBeenCalledWith(expect.anything(), 'c1', 'org-1');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('answers 400 when the connection has a token but no phone number id', async () => {
    getWhatsAppConnection.mockResolvedValueOnce({ meta: { token: 'enc' } });
    const res = await (await buildApp()).request('/api/whatsapp/c1/profile');
    expect(res.status).toBe(400);
  });

  it('calls Meta with the decrypted token and returns the profile', async () => {
    getWhatsAppConnection.mockResolvedValueOnce({ meta: { token: 'enc', phoneNumberId: 'p1' } });
    mockFetch.mockResolvedValueOnce({ json: async () => ({ data: [{ about: 'hello' }] }) });
    const res = await (await buildApp()).request('/api/whatsapp/c1/profile');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ profile: { about: 'hello' } });
    const [url, init] = mockFetch.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(url).toContain('/p1/whatsapp_business_profile');
    expect(init.headers['Authorization']).toBe('Bearer decrypted:enc');
  });

  it('answers 502 when Meta cannot be reached', async () => {
    getWhatsAppConnection.mockResolvedValueOnce({ meta: { token: 'enc', phoneNumberId: 'p1' } });
    mockFetch.mockRejectedValueOnce(new Error('network'));
    const res = await (await buildApp()).request('/api/whatsapp/c1/profile');
    expect(res.status).toBe(502);
  });
});
