import { describe, it, expect, vi, beforeEach } from 'vitest';

const { getConn } = vi.hoisted(() => ({ getConn: vi.fn() }));
vi.mock('../repositories/platform-connections.js', () => ({
  getPlatformConnection: getConn,
  refreshPlatformConnection: vi.fn(),
  createPlatformConnection: vi.fn(),
  findPendingOwnSlackApp: vi.fn(),
}));

import { encryptSecret } from '../lib/secrets.js';
import { ownAppSetup } from '../services/slack-own-app.js';
import { OWN_APP_SCOPE_LIST } from '../services/slack-own-app-setup.js';

const db = {} as never;
const own = (extra: Record<string, unknown> = {}) => ({
  ownApp: true,
  clientId: 'client-1',
  clientSecret: encryptSecret('client-secret'),
  signingSecret: encryptSecret('signing-secret'),
  ...extra,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-for-own-apps');
  vi.stubEnv('APP_URL', 'https://api.example.test');
});

describe('ownAppSetup', () => {
  it('is null for an unknown app, and for a connection that is not an own app', async () => {
    getConn.mockResolvedValue(null);
    expect(await ownAppSetup(db, 'org-a', 'c1')).toBeNull();
    getConn.mockResolvedValue({ id: 'c1', name: 'Shared', status: 'active', meta: { token: 'x' } });
    expect(await ownAppSetup(db, 'org-a', 'c1')).toBeNull();
  });

  it('gives the lists, the three addresses and the manifest before the app is installed', async () => {
    getConn.mockResolvedValue({ id: 'c1', name: 'Acme', status: 'pending', meta: own() });
    const setup = await ownAppSetup(db, 'org-a', 'c1');
    expect(setup).toMatchObject({ installed: false, teamName: '', missingScopes: [] });
    expect(setup?.interactionsUrl).toBe('https://api.example.test/api/connectors/slack/apps/c1/interactions');
    expect(setup?.scopes.map((s) => s.name)).toEqual(OWN_APP_SCOPE_LIST);
    expect(setup?.manifest).toMatchObject({ display_information: { name: 'Acme' } });
  });

  it('names the permissions Slack did not grant once installed', async () => {
    getConn.mockResolvedValue({
      id: 'c1',
      name: 'Acme',
      status: 'active',
      meta: own({ token: encryptSecret('xoxb'), teamName: 'Acme HQ', grantedScopes: ['chat:write'] }),
    });
    const setup = await ownAppSetup(db, 'org-a', 'c1');
    expect(setup).toMatchObject({ installed: true, teamName: 'Acme HQ' });
    expect(setup?.missingScopes).toContain('channels:history');
    expect(setup?.missingScopes).not.toContain('chat:write');
  });

  it('never returns a key, a secret or the bot token', async () => {
    getConn.mockResolvedValue({
      id: 'c1',
      name: 'Acme',
      status: 'active',
      meta: own({ token: encryptSecret('xoxb-real-token'), grantedScopes: [] }),
    });
    const text = JSON.stringify(await ownAppSetup(db, 'org-a', 'c1'));
    for (const secret of ['client-secret', 'signing-secret', 'xoxb-real-token', 'client-1']) {
      expect(text).not.toContain(secret);
    }
  });

  it('asks only the organisation that was given', async () => {
    getConn.mockResolvedValue(null);
    await ownAppSetup(db, 'org-b', 'c1');
    expect(getConn).toHaveBeenCalledWith(db, 'c1', 'org-b');
  });
});
