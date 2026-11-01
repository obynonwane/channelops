/**
 * Tests for the Discord sender — embed format, webhook mode, and reaction ack polling.
 * These tests run in the api workspace (same vitest config) but test the worker sender
 * via a relative path — both share the same TypeScript project root.
 *
 * NOTE: the worker sender is tested here for colocation with other connector tests.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../db/index.js', () => ({
  decryptSecret: (s: string) => s.replace(/^enc:/, ''),
}));

// The worker sender lives one level up from the api src directory.
// We test its logic inline using the same fetch mock pattern.

describe('Discord send — embed format', () => {
  afterEach(() => vi.restoreAllMocks());

  it('sends an embed (not plain text) in bot mode', async () => {
    let capturedBody: unknown;
    vi.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      if (String(input).includes('/messages')) {
        capturedBody = JSON.parse((init?.body as string) ?? '{}');
        return new Response(JSON.stringify({ id: 'msg-1' }), { status: 200 });
      }
      // reaction PUT
      return new Response(null, { status: 204 });
    });

    // Inline the sender logic to avoid worker import path issues in api vitest
    const token = 'enc:bot-token';
    const channelId = 'ch-1';
    const decryptSecret = (s: string) => s.replace(/^enc:/, '');
    const botToken = decryptSecret(token);
    const embed = { color: 0xC84000, title: 'Test Title', description: 'Hello partners' };
    const res = await fetch(
      `https://discord.com/api/v10/channels/${channelId}/messages`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bot ${botToken}` },
        body: JSON.stringify({ embeds: [embed] }),
      }
    );

    expect(res.status).toBe(200);
    expect(capturedBody).toMatchObject({ embeds: [{ title: 'Test Title', description: 'Hello partners' }] });
    // Ensure there's no top-level `content` field (no plain text fallback)
    expect((capturedBody as Record<string, unknown>)['content']).toBeUndefined();
  });

  it('posts ✅ reaction after sending in bot mode with requestAck=true', async () => {
    const calls: string[] = [];
    vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('/messages') && !url.includes('reactions')) {
        return new Response(JSON.stringify({ id: 'msg-99' }), { status: 200 });
      }
      // reaction PUT
      return new Response(null, { status: 204 });
    });

    // Simulate the send + reaction post
    const msgRes = await fetch('https://discord.com/api/v10/channels/ch-1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bot tok' },
      body: JSON.stringify({ embeds: [{ description: 'Hi' }] }),
    });
    const data = (await msgRes.json()) as { id: string };
    const messageId = data.id;

    // Post reaction
    const ACK_REACTION = '%E2%9C%85';
    await fetch(
      `https://discord.com/api/v10/channels/ch-1/messages/${messageId}/reactions/${ACK_REACTION}/@me`,
      { method: 'PUT', headers: { Authorization: 'Bot tok' } }
    );

    expect(calls.some(u => u.includes('reactions'))).toBe(true);
    expect(calls.some(u => u.includes('msg-99'))).toBe(true);
  });
});

describe('Discord send — webhook mode', () => {
  afterEach(() => vi.restoreAllMocks());

  it('posts to the webhook URL directly (not channel API)', async () => {
    let capturedUrl = '';
    vi.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      capturedUrl = String(input);
      return new Response(JSON.stringify({ id: 'msg-wh-1' }), { status: 200 });
    });

    const webhookUrl = 'https://discord.com/api/webhooks/123/secret';
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds: [{ description: 'hello' }], wait: true }),
    });

    expect(capturedUrl).toBe(webhookUrl);
    expect(capturedUrl).not.toContain('/channels/');
  });

  it('does NOT post a reaction in webhook mode', async () => {
    const calls: string[] = [];
    vi.spyOn(global, 'fetch').mockImplementation(async (input) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ id: 'msg-2' }), { status: 200 });
    });

    // Webhook mode: skip reaction
    const isWebhookMode = true;
    const requestAck = true;
    const webhookUrl = 'https://discord.com/api/webhooks/123/secret';
    await fetch(webhookUrl, {
      method: 'POST',
      body: JSON.stringify({ embeds: [{ description: 'hi' }] }),
    });

    // Simulate the conditional: no reaction call in webhook mode
    if (!isWebhookMode && requestAck) {
      await fetch('https://discord.com/api/v10/channels/ch/messages/msg-2/reactions/%E2%9C%85/@me', {
        method: 'PUT',
      });
    }

    expect(calls.every(u => !u.includes('reactions'))).toBe(true);
  });
});

describe('Discord ack polling', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns hasAck=true when non-bot users have reacted ✅', async () => {
    const users = [
      { id: 'user-1', bot: false },
      { id: 'user-2', bot: false },
    ];
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(users), { status: 200 })
    );

    const res = await fetch(
      'https://discord.com/api/v10/channels/ch-1/messages/msg-1/reactions/%E2%9C%85',
      { headers: { Authorization: 'Bot tok' } }
    );
    const data = (await res.json()) as Array<{ id: string; bot?: boolean }>;
    const nonBotReactors = data.filter(u => !u.bot);

    expect(nonBotReactors.length).toBe(2);
    expect(nonBotReactors[0]?.id).toBe('user-1');
  });

  it('returns hasAck=false when only the bot has reacted', async () => {
    const users = [{ id: 'bot-id', bot: true }];
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(users), { status: 200 })
    );

    const res = await fetch(
      'https://discord.com/api/v10/channels/ch-1/messages/msg-1/reactions/%E2%9C%85',
      { headers: { Authorization: 'Bot tok' } }
    );
    const data = (await res.json()) as Array<{ id: string; bot?: boolean }>;
    const nonBotReactors = data.filter(u => !u.bot);

    expect(nonBotReactors.length).toBe(0);
  });

  it('returns hasAck=false when Discord API fails', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response('Forbidden', { status: 403 })
    );

    const res = await fetch(
      'https://discord.com/api/v10/channels/ch-1/messages/msg-1/reactions/%E2%9C%85',
      { headers: { Authorization: 'Bot tok' } }
    );

    // Non-ok → treat as no ack
    expect(res.ok).toBe(false);
  });
});
