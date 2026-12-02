/**
 * Server-side requests to an address a customer typed must never reach our own network.
 * The global fetch is stubbed and must stay untouched: every one of these calls goes through safeFetch.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { sendMattermostMessage } from '../senders/mattermost.js';
import { sendRocketchatMessage } from '../senders/rocketchat.js';
import { sendTeamsMessage } from '../senders/teams.js';
import { sendGoogleChatMessage } from '../senders/google-chat.js';
import { sendDiscordMessage } from '../senders/discord.js';
import { encryptSecret } from '../db/index.js';
import { safeFetch } from '../lib/safe-fetch.js';

const fetchMock = vi.fn();
const payload = { title: 't', text: 'hello' };
const PRIVATE = ['https://127.0.0.1/hook', 'https://169.254.169.254/latest/meta-data/', 'https://10.0.0.5/hook'];

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('BETTER_AUTH_SECRET', 'ssrf-test-secret');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe.each(PRIVATE)('a destination at %s', (url) => {
  it('is not sent to by the Mattermost sender (incoming webhook or server)', async () => {
    await expect(sendMattermostMessage(url, payload)).rejects.toThrow(/not allowed/);
    await expect(sendMattermostMessage('token', payload, { serverUrl: url, channelId: 'c' })).rejects.toThrow(
      /not allowed/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is not sent to by the Rocket.Chat sender (incoming webhook or server)', async () => {
    await expect(sendRocketchatMessage(url, payload)).rejects.toThrow(/not allowed/);
    await expect(
      sendRocketchatMessage('token', payload, { serverUrl: url, channelId: 'c', userId: 'u' }),
    ).rejects.toThrow(/not allowed/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('is not sent to by the Teams, Google Chat or Discord webhook senders', async () => {
    await expect(sendTeamsMessage(url, payload)).rejects.toThrow(/not allowed/);
    await expect(sendGoogleChatMessage(url, payload)).rejects.toThrow(/not allowed/);
    await expect(sendDiscordMessage(encryptSecret(url), 'c', { ...payload, isWebhookMode: true })).rejects.toThrow(
      /not allowed/,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('safeFetch', () => {
  it('refuses private addresses and http:// unless allowed, and a name that resolves to a private address', async () => {
    for (const url of PRIVATE)
      await expect(safeFetch(url, { method: 'POST', body: '{}' })).rejects.toThrow(/not allowed/);
    await expect(safeFetch('http://example.com/x')).rejects.toThrow(/https/);
    await expect(safeFetch('http://127.0.0.1:8080/x', { allowHttp: true })).rejects.toThrow(/not allowed/);
    await expect(safeFetch('https://localhost/hook')).rejects.toThrow(/not allowed/);
  });

  it('talks to a server the install allows, returning a normal Response', async () => {
    const { createServer } = await import('node:http');
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        res.statusCode = 202;
        res.end(`${req.method}:${body}`);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    vi.stubEnv('ALLOW_PRIVATE_OUTBOUND', '1');
    try {
      const res = await safeFetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/x`, {
        method: 'POST',
        body: 'ping',
        allowHttp: true,
      });
      expect(res.status).toBe(202);
      expect(await res.text()).toBe('POST:ping');
    } finally {
      server.close();
    }
  });
});
