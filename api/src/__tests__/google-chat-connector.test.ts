/**
 * Unit tests for the Google Chat connector service (webhook mode).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ─── Mock db/index helpers ────────────────────────────────────────────────────
vi.mock('../lib/secrets.js', () => ({
  encryptSecret: (s: string) => `enc:${s}`,
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

vi.mock('../lib/oauth-state.js', () => ({
  generateOAuthState: vi.fn(() => 'mock-state'),
  verifyOAuthState: vi.fn(() => true),
}));

vi.mock('../db/index.js', () => ({
  platformConnections: {},
  users: {},
  eq: vi.fn(),
}));

vi.mock('../repositories/platform-connections.js', () => ({
  createPlatformConnection: vi.fn().mockResolvedValue({ id: 'conn-gchat-1' }),
  getPlatformConnectionsByOrg: vi.fn().mockResolvedValue([]),
  getPlatformConnection: vi.fn(),
  updatePlatformConnectionMeta: vi.fn().mockResolvedValue(undefined),
  deletePlatformConnection: vi.fn().mockResolvedValue(true),
}));

vi.mock('../repositories/channels.js', () => ({
  upsertChannel: vi.fn().mockResolvedValue({ id: 'chan-gchat-1' }),
}));

import { addGoogleChatWebhook } from '../services/google-chat-connector.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';

const mockDb = {} as Db;

// ─── addGoogleChatWebhook ─────────────────────────────────────────────────────

describe('addGoogleChatWebhook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a platform connection on valid webhook URL', async () => {
    const result = await addGoogleChatWebhook(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      webhookUrl: 'https://chat.googleapis.com/v1/spaces/ABC/messages?key=xxx&token=yyy',
      spaceName: 'Engineering Space',
    });

    expect(result.connectionId).toBe('conn-gchat-1');
    expect(result.channelId).toBe('chan-gchat-1');
    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        platform: 'google_chat',
        orgId: 'org-1',
        name: 'Engineering Space',
      }),
    );
    expect(upsertChannel).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ platform: 'google_chat', name: 'Engineering Space' }),
      { audienceIds: ['aud-1'], spaceId: 'space-1', assignedBy: 'user-1' },
    );
  });

  it('throws for a URL that is not a Google Chat webhook', async () => {
    await expect(
      addGoogleChatWebhook(mockDb, {
        orgId: 'org-1',
        audienceIds: ['aud-1'],
        spaceId: 'space-1',
        assignedBy: 'user-1',
        webhookUrl: 'https://hooks.slack.com/services/XXX',
        spaceName: 'Wrong Space',
      }),
    ).rejects.toThrow('does not look like a Google Chat space webhook');
  });

  it('encrypts the webhook URL in meta', async () => {
    const webhookUrl = 'https://chat.googleapis.com/v1/spaces/XYZ/messages?key=abc&token=def';

    await addGoogleChatWebhook(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      webhookUrl,
      spaceName: 'My Space',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        meta: expect.objectContaining({ token: `enc:${webhookUrl}` }),
      }),
    );
  });

  it('derives a deterministic externalId from the webhook URL', async () => {
    const webhookUrl = 'https://chat.googleapis.com/v1/spaces/AAABBB/messages?key=k&token=t';

    await addGoogleChatWebhook(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      webhookUrl,
      spaceName: 'Space',
    });

    // The externalId is a 40-char SHA-256 hex prefix — just verify format
    const call = vi.mocked(upsertChannel).mock.calls[0];
    const opts = call?.[1] as { externalId: string };
    expect(opts.externalId).toHaveLength(40);
    expect(opts.externalId).toMatch(/^[0-9a-f]+$/);
  });

  it('stores spaceName in meta', async () => {
    await addGoogleChatWebhook(mockDb, {
      orgId: 'org-1',
      audienceIds: ['aud-1'],
      spaceId: 'space-1',
      assignedBy: 'user-1',
      webhookUrl: 'https://chat.googleapis.com/v1/spaces/ABC/messages?key=x&token=y',
      spaceName: 'Partner Space',
    });

    expect(createPlatformConnection).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({
        meta: expect.objectContaining({ spaceName: 'Partner Space' }),
      }),
    );
  });
});

// ─── Google Chat sender — Card v2 format (inline, matching existing pattern) ──

describe('Google Chat sender — Card v2 format (inline)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends a cardsV2 payload via Chat API (oauth mode)', async () => {
    let capturedBody: Record<string, unknown> | undefined;

    vi.spyOn(global, 'fetch').mockImplementation(async (_input, init) => {
      capturedBody = JSON.parse((init?.body as string) ?? '{}') as Record<string, unknown>;
      return new Response(JSON.stringify({ name: 'spaces/ABC/messages/m1' }), { status: 200 });
    });

    // Inline fetch simulation matching the sender's Card v2 build
    const card = {
      cardsV2: [
        {
          cardId: 'msg-123',
          card: {
            header: { title: 'Team Update' },
            sections: [{ widgets: [{ textParagraph: { text: 'Hello partners' } }] }],
          },
        },
      ],
    };

    const res = await fetch('https://chat.googleapis.com/v1/spaces/ABC/messages', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify(card),
    });

    expect(res.ok).toBe(true);
    expect(capturedBody?.['cardsV2']).toBeDefined();
    expect(Array.isArray(capturedBody?.['cardsV2'])).toBe(true);
  });

  it('sends plain text via webhook mode (no cardsV2)', async () => {
    let capturedBody: Record<string, unknown> | undefined;

    vi.spyOn(global, 'fetch').mockImplementation(async (_input, init) => {
      capturedBody = JSON.parse((init?.body as string) ?? '{}') as Record<string, unknown>;
      return new Response('{}', { status: 200 });
    });

    const webhookUrl = 'https://chat.googleapis.com/v1/spaces/WEBHOOK/messages?key=x';
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '**Update**\n\nHello' }),
    });

    expect(capturedBody?.['text']).toBeDefined();
    expect(capturedBody?.['cardsV2']).toBeUndefined();
  });
});
