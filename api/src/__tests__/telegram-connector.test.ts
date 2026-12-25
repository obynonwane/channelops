/**
 * Unit tests for the Telegram connector service.
 * All external fetch calls and DB queries are mocked.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('../db/index.js', () => ({
  platformConnections: {},
  channels: {},
  orgs: {},
  eq: vi.fn(),
  and: vi.fn(),
}));
vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-123' }),
}));
vi.mock('../repositories/channels.js', () => ({
  ChannelChoiceError: class ChannelChoiceError extends Error {},
  upsertChannel: vi.fn().mockResolvedValue({ id: 'chan-456', name: 'Test Group' }),
}));

import {
  getSharedBotToken,
  createInviteSession,
  markInviteAsTest,
  getInviteSession,
  markSessionDetected,
  telegramApi,
  getSharedBotInfo,
  handleStartCommand,
  handleMyChatMember,
  handleConnectWithoutCode,
} from '../services/telegram-connector.js';
import { registerSharedWebhookOnStart } from '../services/telegram-shared-webhook.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';

const mockDb = {
  query: {
    platformConnections: { findFirst: vi.fn().mockResolvedValue(null) },
    channels: { findFirst: vi.fn().mockResolvedValue(null) },
    orgs: { findFirst: vi.fn().mockResolvedValue({ plan: 'starter' }) },
  },
  select: vi.fn().mockReturnThis(),
  from: vi.fn().mockReturnThis(),
  where: vi.fn().mockResolvedValue([]),
} as unknown as Db;

describe('getSharedBotToken', () => {
  it('returns token when env var is set', () => {
    process.env['TELEGRAM_BOT_TOKEN'] = 'tok-test';
    expect(getSharedBotToken()).toBe('tok-test');
  });

  it('throws when env var is missing', () => {
    delete process.env['TELEGRAM_BOT_TOKEN'];
    expect(() => getSharedBotToken()).toThrow('TELEGRAM_BOT_TOKEN');
  });
});

describe('createInviteSession / getInviteSession', () => {
  afterEach(() => vi.clearAllMocks());

  it('creates a session with 24h TTL', () => {
    const before = Date.now();
    const code = createInviteSession('org-1', null);
    expect(typeof code).toBe('string');
    expect(code.length).toBeGreaterThan(0);
    const session = getInviteSession(code);
    expect(session).toBeDefined();
    expect(session!.orgId).toBe('org-1');
    expect(session!.spaceId).toBeNull();
    const expectedExpiry = before + 24 * 60 * 60_000;
    expect(session!.expiresAt).toBeGreaterThanOrEqual(expectedExpiry - 2000);
    expect(session!.expiresAt).toBeLessThanOrEqual(expectedExpiry + 2000);
  });

  it('stores spaceId when provided', () => {
    const code = createInviteSession('org-2', 'space-abc');
    expect(getInviteSession(code)!.spaceId).toBe('space-abc');
  });

  it('returns undefined for unknown code', () => {
    expect(getInviteSession('no-such-code')).toBeUndefined();
  });
});

describe('markSessionDetected', () => {
  it('marks a session with a channelId', () => {
    const code = createInviteSession('org-3', null);
    markSessionDetected(code, 'chan-789');
    expect(getInviteSession(code)!.detectedChannelId).toBe('chan-789');
  });

  it('no-ops for unknown code', () => {
    expect(() => markSessionDetected('ghost', 'chan-x')).not.toThrow();
  });
});

describe('telegramApi', () => {
  beforeEach(() => {
    process.env['TELEGRAM_BOT_TOKEN'] = 'test-token';
    mockFetch.mockResolvedValue({
      json: () => Promise.resolve({ ok: true, result: { id: 1, username: 'Bot' } }),
    });
  });
  afterEach(() => {
    delete process.env['TELEGRAM_BOT_TOKEN'];
    vi.clearAllMocks();
  });

  it('calls correct Telegram URL', async () => {
    await telegramApi('getMe');
    expect(mockFetch).toHaveBeenCalledWith('https://api.telegram.org/bottest-token/getMe', expect.any(Object));
  });

  it('POSTs body as JSON', async () => {
    await telegramApi('sendMessage', { chat_id: '-100', text: 'hi' });
    const call = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(call[1].method).toBe('POST');
    expect(JSON.parse(call[1].body as string)).toEqual({ chat_id: '-100', text: 'hi' });
  });
});

describe('getSharedBotInfo', () => {
  afterEach(() => vi.clearAllMocks());

  it('returns id and username', async () => {
    process.env['TELEGRAM_BOT_TOKEN'] = 'test-token';
    mockFetch.mockResolvedValue({
      json: () => Promise.resolve({ ok: true, result: { id: 42, username: 'ChannelOpsBot' } }),
    });
    const info = await getSharedBotInfo();
    expect(info).toEqual({ id: '42', username: 'ChannelOpsBot' });
    delete process.env['TELEGRAM_BOT_TOKEN'];
  });

  it('throws when ok is false', async () => {
    process.env['TELEGRAM_BOT_TOKEN'] = 'test-token';
    mockFetch.mockResolvedValue({
      json: () => Promise.resolve({ ok: false, description: 'Not Found' }),
    });
    await expect(getSharedBotInfo()).rejects.toThrow();
    delete process.env['TELEGRAM_BOT_TOKEN'];
  });
});

describe('handleStartCommand', () => {
  beforeEach(() => {
    process.env['TELEGRAM_BOT_TOKEN'] = 'test-token';
    mockFetch.mockResolvedValue({
      json: () => Promise.resolve({ ok: true, result: { id: 1, username: 'TestBot' } }),
    });
  });
  afterEach(() => {
    delete process.env['TELEGRAM_BOT_TOKEN'];
    vi.clearAllMocks();
  });

  it('returns null for unknown session code', async () => {
    const result = await handleStartCommand(mockDb, 'bad-code-xyz', '-1001', 'Group');
    expect(result).toBeNull();
  });

  it('refuses an invite made without an audience and says how to start again', async () => {
    const code = createInviteSession('org-old', null);
    const result = await handleStartCommand(mockDb, code, '-2002', 'Old Group');
    expect(result).toBeNull();
    expect(upsertChannel).not.toHaveBeenCalled();
    const sent = mockFetch.mock.calls.map((c) => String(c[1]?.body ?? '')).join(' ');
    expect(sent).toContain('Open ChannelOps and start the invite again so you can pick an audience.');
  });

  it('asks the group to start again when the invite audience was deleted since', async () => {
    const code = createInviteSession('org-del', null, null, null, ['aud-gone']);
    vi.mocked(upsertChannel).mockRejectedValueOnce(new Error('That audience does not belong to this organisation'));
    expect(await handleStartCommand(mockDb, code, '-2003', 'Group')).toBeNull();
    const sent = mockFetch.mock.calls.map((c) => String(c[1]?.body ?? '')).join(' ');
    expect(sent).toContain('start the invite again');
  });

  it('registers channel for valid session code', async () => {
    const code = createInviteSession('org-reg', null, null, null, ['aud-1']);
    const result = await handleStartCommand(mockDb, code, '-2001', 'FastCo Group');
    expect(result).not.toBeNull();
    expect(result?.channelId).toBeTruthy();
  });

  it('registers a group from a test invite with no audience, as a test channel', async () => {
    const code = createInviteSession('org-test', null);
    markInviteAsTest(code);
    const result = await handleStartCommand(mockDb, code, '-2004', 'Test Group');
    expect(result).not.toBeNull();
    expect(upsertChannel).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ env: 'test', externalId: '-2004' }),
      { audienceIds: [] },
    );
  });

  it('still treats a live invite with no audience as an old invite', async () => {
    const code = createInviteSession('org-live-none', null);
    expect(await handleStartCommand(mockDb, code, '-2005', 'Group')).toBeNull();
    expect(upsertChannel).not.toHaveBeenCalled();
  });
});

describe('handleMyChatMember', () => {
  beforeEach(() => {
    process.env['TELEGRAM_BOT_TOKEN'] = 'test-token';
    mockFetch.mockResolvedValue({
      json: () => Promise.resolve({ ok: true, result: { id: 1, username: 'TestBot' } }),
    });
  });
  afterEach(() => {
    delete process.env['TELEGRAM_BOT_TOKEN'];
    vi.clearAllMocks();
  });

  it("does not register an unknown chat to another organisation's pending invite", async () => {
    const codeA = createInviteSession('org-a', null);
    const codeB = createInviteSession('org-b', null);

    const result = await handleMyChatMember(mockDb, 'administrator', '-3001', "Someone else's group");

    expect(result).toBeNull();
    expect(upsertChannel).not.toHaveBeenCalled();
    expect(getInviteSession(codeA)?.detectedChannelId).toBeUndefined();
    expect(getInviteSession(codeB)?.detectedChannelId).toBeUndefined();
    const sent = mockFetch.mock.calls.map((c) => String(c[1]?.body ?? '')).join(' ');
    expect(sent).toContain('a few seconds');
  });

  it('tells the group how to link it', async () => {
    createInviteSession('org-c', null);
    await handleMyChatMember(mockDb, 'member', '-3002', 'Group');
    const sent = mockFetch.mock.calls.map((c) => String(c[1]?.body ?? '')).join(' ');
    expect(sent).toContain('Integrations → Platforms');
    expect(sent).toContain('Add a group');
    expect(sent).toContain('Get the link');
    expect(sent).toContain('ends with a code');
    expect(sent).not.toContain('/connect');
    expect(sent).not.toContain('Integrations → Telegram');
    expect(sent).toContain('If you added it with the link');
    expect(sent).not.toContain('Add a Telegram group');
    expect(sent).not.toContain('not linked yet');
    expect(sent).not.toContain('invite link');
  });
});

describe('handleConnectWithoutCode', () => {
  beforeEach(() => {
    process.env['TELEGRAM_BOT_TOKEN'] = 'test-token';
    mockFetch.mockResolvedValue({ json: () => Promise.resolve({ ok: true, result: {} }) });
  });
  afterEach(() => {
    delete process.env['TELEGRAM_BOT_TOKEN'];
    vi.clearAllMocks();
  });

  it('tells an unlinked group where to get the code and to send /connect', async () => {
    await handleConnectWithoutCode(mockDb, '-4001');
    const sent = mockFetch.mock.calls.map((c) => String(c[1]?.body ?? '')).join(' ');
    expect(sent).toContain('not linked yet');
    expect(sent).toContain('Integrations → Platforms');
    expect(sent).toContain('Add a group');
    expect(sent).toContain('Get the link');
    expect(sent).toContain('ends with a code');
    expect(sent).toContain('without a code does not work');
    expect(sent).not.toContain('/connect');
    expect(sent).not.toContain('Integrations → Telegram');
    expect(sent).not.toContain('Add a Telegram group');
    expect(sent).not.toContain('invite link');
  });
});

describe('registerSharedWebhookOnStart', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'SECRET-BOT-TOKEN-123');
    vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', 'sec');
    vi.stubEnv('NODE_ENV', 'production');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('registers the webhook with the secret at the https address', async () => {
    mockFetch.mockResolvedValue({ json: async () => ({ ok: true }) });
    expect(await registerSharedWebhookOnStart('https://api.example.com/')).toBe('registered');
    const [url, init] = mockFetch.mock.calls[0] as [string, { body: string }];
    expect(url).toBe('https://api.telegram.org/botSECRET-BOT-TOKEN-123/setWebhook');
    const body = JSON.parse(init.body) as Record<string, unknown>;
    expect(body['url']).toBe('https://api.example.com/webhooks/telegram');
    expect(body['secret_token']).toBe('sec');
  });

  it('does nothing outside production, without the bot token, the webhook secret or an https address', async () => {
    vi.stubEnv('TELEGRAM_BOT_TOKEN', '');
    expect(await registerSharedWebhookOnStart('https://api.example.com')).toBe('skipped');
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'SECRET-BOT-TOKEN-123');
    vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', '');
    expect(await registerSharedWebhookOnStart('https://api.example.com')).toBe('skipped');
    vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', 'sec');
    expect(await registerSharedWebhookOnStart('http://localhost:3001')).toBe('skipped');
    vi.stubEnv('NODE_ENV', 'development');
    expect(await registerSharedWebhookOnStart('https://api.example.com')).toBe('skipped');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('reports a failure without throwing and without printing the token', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mockFetch.mockResolvedValue({ json: async () => ({ ok: false, description: 'Unauthorized' }) });
    expect(await registerSharedWebhookOnStart('https://api.example.com')).toBe('failed');
    mockFetch.mockRejectedValue(
      new Error('request to https://api.telegram.org/botSECRET-BOT-TOKEN-123/setWebhook failed'),
    );
    expect(await registerSharedWebhookOnStart('https://api.example.com')).toBe('failed');
    expect(JSON.stringify(log.mock.calls)).not.toContain('SECRET-BOT-TOKEN-123');
    log.mockRestore();
  });
});
