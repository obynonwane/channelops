import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHmac } from 'node:crypto';

const {
  getSlack,
  setRevoked,
  channelsOfConnection,
  channelByExternalId,
  healthAdd,
  ingest,
  getConn,
  refresh,
  create,
  findPending,
} = vi.hoisted(() => ({
  getSlack: vi.fn(),
  setRevoked: vi.fn(),
  channelsOfConnection: vi.fn(),
  channelByExternalId: vi.fn(),
  healthAdd: vi.fn(),
  ingest: vi.fn(),
  getConn: vi.fn(),
  refresh: vi.fn(),
  create: vi.fn(),
  findPending: vi.fn(),
}));

vi.mock('../queues.js', () => ({ channelHealthQueue: { add: healthAdd } }));
vi.mock('../services/monitoring.js', () => ({ ingestMessage: ingest }));
vi.mock('../repositories/platform-connections.js', () => ({
  getSlackConnectionAcrossOrgs: getSlack,
  setConnectionsRevokedAcrossOrgs: setRevoked,
  getPlatformConnection: getConn,
  refreshPlatformConnection: refresh,
  createPlatformConnection: create,
  findPendingOwnSlackApp: findPending,
}));
vi.mock('../repositories/channels.js', () => ({
  listChannelIdsForConnectionsAcrossOrgs: channelsOfConnection,
  findChannelByExternalId: channelByExternalId,
}));

import { encryptSecret, decryptSecret } from '../lib/secrets.js';
import { finishOwnAppInstall, ownAppInstallUrl, ownAppKeys, saveOwnSlackApp } from '../services/slack-own-app.js';
import { handleOwnAppEvent } from '../services/slack-own-app-events.js';

const db = {} as never;
const meta = (signingSecret: string) => ({
  ownApp: true,
  clientId: 'client-1',
  clientSecret: encryptSecret('client-secret'),
  signingSecret: encryptSecret(signingSecret),
});

function signed(secret: string, body: unknown, ageSeconds = 0) {
  const rawBody = JSON.stringify(body);
  const timestamp = String(Math.floor(Date.now() / 1000) - ageSeconds);
  const signature = 'v0=' + createHmac('sha256', secret).update(`v0:${timestamp}:${rawBody}`).digest('hex');
  return { rawBody, timestamp, signature };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-for-own-apps');
  vi.stubEnv('APP_URL', 'https://api.example.test');
  getSlack.mockResolvedValue({ id: 'conn-a', orgId: 'org-a', meta: meta('secret-a') });
  channelsOfConnection.mockResolvedValue([{ id: 'ch-1' }]);
  channelByExternalId.mockResolvedValue(null);
  findPending.mockResolvedValue(undefined);
});

describe('saveOwnSlackApp', () => {
  it('stores the keys encrypted, as pending, and returns the two addresses without any key', async () => {
    create.mockResolvedValue({ id: 'conn-new' });
    const result = await saveOwnSlackApp(db, 'org-a', {
      name: 'Acme Updates',
      clientId: 'client-1',
      clientSecret: 'client-secret',
      signingSecret: 'signing-secret',
    });
    const saved = create.mock.calls[0]?.[1];
    expect(saved.status).toBe('pending');
    expect(saved.meta.clientSecret).not.toContain('client-secret');
    expect(decryptSecret(saved.meta.signingSecret)).toBe('signing-secret');
    expect(result.redirectUrl).toBe('https://api.example.test/api/connectors/slack/apps/conn-new/callback');
    expect(result.eventsUrl).toBe('https://api.example.test/api/connectors/slack/apps/conn-new/events');
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('marks the app as set up by the team in the same insert, only when asked', async () => {
    create.mockResolvedValue({ id: 'conn-new' });
    const input = { name: 'Acme', clientId: 'client-1', clientSecret: 'c', signingSecret: 's' };
    await saveOwnSlackApp(db, 'org-a', input, { reuse: false, managed: true });
    expect(create.mock.calls[0]?.[1].meta.managedByChannelOps).toBe(true);
    create.mockClear();
    await saveOwnSlackApp(db, 'org-a', input, { reuse: false });
    expect(create.mock.calls[0]?.[1].meta.managedByChannelOps).toBeUndefined();
  });

  it('always adds a new row when asked not to reuse (staff fulfilling a request)', async () => {
    findPending.mockResolvedValue({ id: 'conn-old' });
    create.mockResolvedValue({ id: 'conn-new' });
    const result = await saveOwnSlackApp(
      db,
      'org-a',
      { name: 'Acme', clientId: 'client-1', clientSecret: 'c', signingSecret: 's' },
      { reuse: false },
    );
    expect(refresh).not.toHaveBeenCalled();
    expect(result.redirectUrl).toContain('/apps/conn-new/callback');
  });

  it('updates the app that is already saved and not installed instead of adding another', async () => {
    findPending.mockResolvedValue({ id: 'conn-old' });
    refresh.mockResolvedValue({ id: 'conn-old' });
    const result = await saveOwnSlackApp(db, 'org-a', {
      name: 'Acme Updates 2',
      clientId: 'client-1',
      clientSecret: 'client-secret',
      signingSecret: 'new-signing-secret',
    });
    expect(create).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledWith(
      db,
      'conn-old',
      'org-a',
      expect.objectContaining({ name: 'Acme Updates 2', status: 'pending' }),
    );
    expect(result.redirectUrl).toContain('/apps/conn-old/callback');
  });
});

describe('ownAppKeys', () => {
  it('reads the keys of an own app and nothing for a shared one', () => {
    expect(ownAppKeys(meta('s'))).toEqual({ clientId: 'client-1', clientSecret: 'client-secret', signingSecret: 's' });
    expect(ownAppKeys({ token: 'x' })).toBeNull();
    expect(ownAppKeys(null)).toBeNull();
  });

  it('gives null when a key cannot be read', () => {
    expect(ownAppKeys({ ownApp: true, clientId: 'c', clientSecret: 'garbage', signingSecret: 'garbage' })).toBeNull();
  });
});

describe('ownAppInstallUrl', () => {
  it("uses that app's own client id and its own redirect address", () => {
    const url = new URL(ownAppInstallUrl('conn-a', ownAppKeys(meta('s'))!, 'state-1'));
    expect(url.searchParams.get('client_id')).toBe('client-1');
    expect(url.searchParams.get('state')).toBe('state-1');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://api.example.test/api/connectors/slack/apps/conn-a/callback',
    );
  });
});

describe('finishOwnAppInstall', () => {
  const reply = (body: Record<string, unknown>) => vi.fn().mockResolvedValue({ json: () => Promise.resolve(body) });

  beforeEach(() => getConn.mockResolvedValue({ id: 'conn-a', name: 'Acme Updates', meta: meta('s') }));

  it("exchanges the code with the app's own keys and stores the token encrypted", async () => {
    const ask = reply({
      ok: true,
      access_token: 'xoxb-new',
      bot_user_id: 'U1',
      app_id: 'A1',
      scope: 'chat:write,channels:read',
      team: { id: 'T1', name: 'Acme' },
    });
    expect(await finishOwnAppInstall(db, 'org-a', 'conn-a', 'code-1', ask)).toBe(true);
    const sent = (ask.mock.calls[0]?.[1].body as URLSearchParams).toString();
    expect(sent).toContain('client_id=client-1');
    expect(sent).toContain('client_secret=client-secret');
    const stored = refresh.mock.calls[0]?.[3];
    expect(stored.status).toBe('active');
    expect(stored.meta.teamName).toBe('Acme');
    expect(stored.meta.ownApp).toBe(true);
    expect(decryptSecret(stored.meta.token)).toBe('xoxb-new');
  });

  it('stores nothing when Slack refuses the code', async () => {
    expect(await finishOwnAppInstall(db, 'org-a', 'conn-a', 'bad', reply({ ok: false, error: 'invalid_code' }))).toBe(
      false,
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refuses a connection that is not an own app', async () => {
    getConn.mockResolvedValue({ id: 'conn-a', name: 'x', meta: { token: 'x' } });
    expect(await finishOwnAppInstall(db, 'org-a', 'conn-a', 'c', reply({ ok: true }))).toBe(false);
  });
});

describe('handleOwnAppEvent', () => {
  const req = (secret: string, body: unknown, age = 0) => ({ connectionId: 'conn-a', ...signed(secret, body, age) });

  it('answers the address check when the signature is right', async () => {
    const result = await handleOwnAppEvent(db, req('secret-a', { type: 'url_verification', challenge: 'abc' }));
    expect(result).toEqual({ status: 200, body: { challenge: 'abc' } });
  });

  it("rejects a body signed with another app's secret, before reading it", async () => {
    const result = await handleOwnAppEvent(
      db,
      req('secret-b', { type: 'event_callback', event: { type: 'app_uninstalled' } }),
    );
    expect(result.status).toBe(403);
    expect(setRevoked).not.toHaveBeenCalled();
  });

  it('rejects an old request', async () => {
    expect((await handleOwnAppEvent(db, req('secret-a', { type: 'url_verification' }, 3600))).status).toBe(400);
  });

  it('does not say anything about an unknown address or a shared app', async () => {
    getSlack.mockResolvedValue(null);
    expect((await handleOwnAppEvent(db, req('secret-a', {}))).status).toBe(404);
    getSlack.mockResolvedValue({ id: 'conn-a', orgId: 'org-a', meta: { token: 'x' } });
    expect((await handleOwnAppEvent(db, req('secret-a', {}))).status).toBe(404);
  });

  it('rejects a signed body that is not JSON', async () => {
    const rawBody = 'not json';
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = 'v0=' + createHmac('sha256', 'secret-a').update(`v0:${timestamp}:${rawBody}`).digest('hex');
    expect((await handleOwnAppEvent(db, { connectionId: 'conn-a', rawBody, timestamp, signature })).status).toBe(400);
  });

  it('revokes only this app and checks only its channels when it is uninstalled', async () => {
    const result = await handleOwnAppEvent(
      db,
      req('secret-a', { type: 'event_callback', event: { type: 'app_uninstalled' } }),
    );
    expect(result.status).toBe(200);
    expect(setRevoked).toHaveBeenCalledWith(db, ['conn-a']);
    expect(channelsOfConnection).toHaveBeenCalledWith(db, ['conn-a']);
    expect(healthAdd).toHaveBeenCalledTimes(1);
  });

  it('does not revoke the app when only a user token was revoked', async () => {
    getSlack.mockResolvedValue({ id: 'conn-a', orgId: 'org-a', meta: { ...meta('secret-a'), botUserId: 'UBOT' } });
    const event = { type: 'tokens_revoked', tokens: { oauth: ['U2'] } };
    await handleOwnAppEvent(db, req('secret-a', { type: 'event_callback', event }));
    expect(setRevoked).not.toHaveBeenCalled();
  });

  it('revokes the app when its own bot token was revoked', async () => {
    getSlack.mockResolvedValue({ id: 'conn-a', orgId: 'org-a', meta: { ...meta('secret-a'), botUserId: 'UBOT' } });
    const event = { type: 'tokens_revoked', tokens: { bot: ['UBOT'] } };
    await handleOwnAppEvent(db, req('secret-a', { type: 'event_callback', event }));
    expect(setRevoked).toHaveBeenCalledWith(db, ['conn-a']);
  });

  it("checks a channel that is archived, in this app's organisation only", async () => {
    channelByExternalId.mockResolvedValue({ id: 'ch-9' });
    await handleOwnAppEvent(
      db,
      req('secret-a', { type: 'event_callback', event: { type: 'channel_archive', channel: 'C9' } }),
    );
    expect(channelByExternalId).toHaveBeenCalledWith(db, 'org-a', 'slack', 'C9');
    expect(healthAdd).toHaveBeenCalledTimes(1);
  });

  it("keeps a monitored message for this app's organisation", async () => {
    channelByExternalId.mockResolvedValue({ id: 'ch-1', monitor: true });
    await handleOwnAppEvent(
      db,
      req('secret-a', {
        type: 'event_callback',
        event: { type: 'message', channel: 'C1', text: 'hi', user: 'U1', ts: '1.1' },
      }),
    );
    expect(ingest).toHaveBeenCalledWith(
      db,
      expect.objectContaining({ orgId: 'org-a', externalChannelId: 'C1', body: 'hi' }),
    );
  });

  it('ignores bot messages and channels that are not monitored', async () => {
    channelByExternalId.mockResolvedValue({ id: 'ch-1', monitor: false });
    await handleOwnAppEvent(
      db,
      req('secret-a', { type: 'event_callback', event: { type: 'message', channel: 'C1', text: 'hi' } }),
    );
    await handleOwnAppEvent(
      db,
      req('secret-a', { type: 'event_callback', event: { type: 'message', channel: 'C1', text: 'hi', bot_id: 'B1' } }),
    );
    expect(ingest).not.toHaveBeenCalled();
  });
});
