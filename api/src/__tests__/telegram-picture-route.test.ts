import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const findConnection = vi.fn();
const readStoredLogo = vi.fn();
const setTelegramBotPicture = vi.fn();
let role = 'org_admin';

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../repositories/platform-connections.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  findConnectionForPlatform: findConnection,
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    c.set('orgRole', role);
    await next();
  },
}));
vi.mock('../services/org-logo.js', () => ({ readStoredLogo }));
vi.mock('../services/telegram-connector.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  setTelegramBotPicture,
  ownBotTokenOf: (meta: { own?: boolean } | undefined) => (meta?.own ? 'own-token' : undefined),
}));

const { telegramRoute } = await import('../routes/connectors/telegram.js');
const app = new Hono().route('/t', telegramRoute);
const post = () => app.request('/t/branding/picture', { method: 'POST' });

beforeEach(() => {
  vi.resetAllMocks();
  role = 'org_admin';
  findConnection.mockResolvedValue({ meta: { own: true } });
  readStoredLogo.mockResolvedValue({ ok: true, bytes: Buffer.from('jpg'), isJpeg: true });
});

describe('GET /branding', () => {
  const get = () => app.request('/t/branding');
  it('says whether the connection is the organisation’s own bot', async () => {
    expect(((await (await get()).json()) as { ownBot: boolean }).ownBot).toBe(true);
    findConnection.mockResolvedValue({ meta: {} });
    expect(((await (await get()).json()) as { ownBot: boolean }).ownBot).toBe(false);
  });
});

describe('PATCH /branding', () => {
  const patch = () =>
    app.request('/t/branding', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Acme', aboutText: 'Hi' }),
    });

  it('does not pretend to save when Telegram is not connected', async () => {
    findConnection.mockResolvedValue(undefined);
    const res = await patch();
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe('Connect Telegram first, then set the bot name.');
  });
});

describe('POST /branding/picture', () => {
  it('sets the saved JPG logo as the own bot picture with the bot token', async () => {
    const res = await post();
    expect(res.status).toBe(200);
    expect(setTelegramBotPicture).toHaveBeenCalledWith(Buffer.from('jpg'), 'own-token');
  });

  it('says it needs an own bot on the shared bot', async () => {
    findConnection.mockResolvedValue({ meta: {} });
    const res = await post();
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe('This needs your own Telegram bot.');
    expect(setTelegramBotPicture).not.toHaveBeenCalled();
  });

  it('asks for a JPG when the logo is a PNG', async () => {
    readStoredLogo.mockResolvedValue({ ok: true, bytes: Buffer.from('png'), isJpeg: false });
    const res = await post();
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('JPG');
    expect(setTelegramBotPicture).not.toHaveBeenCalled();
  });

  it('asks to upload again when the logo is a pasted address', async () => {
    readStoredLogo.mockResolvedValue({ ok: false, reason: 'not_stored' });
    expect((await post()).status).toBe(400);
  });

  it('blames the server, not the customer, when the saved logo cannot be read', async () => {
    readStoredLogo.mockResolvedValue({ ok: false, reason: 'unreadable' });
    expect((await post()).status).toBe(502);
  });

  it('answers in plain words when Telegram refuses, without the token', async () => {
    setTelegramBotPicture.mockRejectedValue(new Error('PHOTO_INVALID own-token'));
    const res = await post();
    expect(res.status).toBe(502);
    const text = JSON.stringify(await res.json());
    expect(text).toContain('Telegram did not accept the picture');
    expect(text).not.toContain('own-token');
  });

  it('is for Org Owners and Org Admins only', async () => {
    role = 'member';
    expect((await post()).status).toBe(403);
    expect(setTelegramBotPicture).not.toHaveBeenCalled();
  });
});
