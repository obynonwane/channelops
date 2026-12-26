import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const getSession = vi.fn();
const consume = vi.fn();
const getUser = vi.fn();
const finish = vi.fn();
const getConn = vi.fn();
const handleEvent = vi.fn();
const handleInteraction = vi.fn();
const save = vi.fn();
const saveHome = vi.fn();
const refuse = vi.fn();
const generate = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../auth.js', () => ({ getAuth: () => ({ api: { getSession } }) }));
vi.mock('../lib/oauth-state.js', () => ({ generateOAuthState: generate, consumeOAuthState: consume }));
vi.mock('../repositories/users.js', async (orig) => ({ ...(await orig<object>()), getUserById: getUser }));
vi.mock('../repositories/platform-connections.js', async (orig) => ({
  ...(await orig<object>()),
  getPlatformConnection: getConn,
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));
vi.mock('../middleware/space-access.js', () => ({
  requireConnectorAdmin: async (_c: unknown, next: () => Promise<void>) => next(),
}));
vi.mock('../routes/connectors/home-space.js', async (orig) => ({
  ...(await orig<object>()),
  saveHomeSpace: saveHome,
  refuseSpaceTheCallerCannotManage: refuse,
}));
vi.mock('../services/slack-own-app-events.js', () => ({
  handleOwnAppEvent: handleEvent,
  handleOwnAppInteraction: handleInteraction,
}));
vi.mock('../services/slack-own-app.js', async (orig) => ({
  ...(await orig<object>()),
  finishOwnAppInstall: finish,
  saveOwnSlackApp: save,
}));

const { slackAppsRoute } = await import('../routes/connectors/slack-own-apps.js');
const { encryptSecret } = await import('../lib/secrets.js');
const app = new Hono().route('/apps', slackAppsRoute);
const ID = '11111111-1111-4111-8111-111111111111';
const location = (res: Response) => res.headers.get('location') ?? '';

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('BETTER_AUTH_SECRET', 'route-test-secret');
  vi.stubEnv('APP_URL', 'https://api.example.test');
  getSession.mockResolvedValue({ user: { id: 'user-1' } });
  getUser.mockResolvedValue({ orgId: 'org-1', orgRole: 'org_admin' });
  consume.mockResolvedValue(true);
  finish.mockResolvedValue(true);
  generate.mockReturnValue('state-1');
  refuse.mockResolvedValue(null);
});

describe('POST /apps', () => {
  const post = (body: unknown) =>
    app.request('/apps', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
    });

  it('saves the app and answers with the two addresses', async () => {
    save.mockResolvedValue({ connectionId: ID, redirectUrl: 'r', eventsUrl: 'e' });
    const res = await post({ name: 'Acme', clientId: 'c', clientSecret: 's', signingSecret: 'x' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ connectionId: ID, redirectUrl: 'r', eventsUrl: 'e' });
  });

  it('refuses a body without the signing secret', async () => {
    expect((await post({ name: 'Acme', clientId: 'c', clientSecret: 's' })).status).toBe(400);
    expect(save).not.toHaveBeenCalled();
  });
});

describe('GET /apps/:id/install', () => {
  it("sends the person to Slack with that app's own client id", async () => {
    getConn.mockResolvedValue({
      id: ID,
      meta: { ownApp: true, clientId: 'client-9', clientSecret: encryptSecret('a'), signingSecret: encryptSecret('b') },
    });
    const res = await app.request(`/apps/${ID}/install`);
    const url = new URL(location(res));
    expect(url.host).toBe('slack.com');
    expect(url.searchParams.get('client_id')).toBe('client-9');
    expect(url.searchParams.get('state')).toBe('state-1');
  });

  it('carries the chosen Space into the sign-in state', async () => {
    getConn.mockResolvedValue({
      id: ID,
      meta: { ownApp: true, clientId: 'c', clientSecret: encryptSecret('a'), signingSecret: encryptSecret('b') },
    });
    const space = '22222222-2222-4222-8222-222222222222';
    await app.request(`/apps/${ID}/install?spaceId=${space}`);
    expect(generate).toHaveBeenCalledWith('user-1', space);
  });

  it('refuses a Space the person cannot add channels to', async () => {
    refuse.mockResolvedValue({ status: 403, error: 'You do not have access to add channels to that team.' });
    const res = await app.request(`/apps/${ID}/install?spaceId=22222222-2222-4222-8222-222222222222`);
    expect(res.status).toBe(403);
    expect(getConn).not.toHaveBeenCalled();
  });

  it('answers not found for a connection that is not an own app', async () => {
    getConn.mockResolvedValue({ id: ID, meta: { token: 'x' } });
    expect((await app.request(`/apps/${ID}/install`)).status).toBe(404);
  });
});

describe('GET /apps/:id/callback', () => {
  const callback = (query: string) => app.request(`/apps/${ID}/callback${query}`);

  it('connects the app for an admin with a fresh state', async () => {
    expect(location(await callback('?code=c&state=s'))).toContain(`connected=slack&id=${ID}`);
    expect(finish).toHaveBeenCalledWith(expect.anything(), 'org-1', ID, 'c');
    expect(saveHome).toHaveBeenCalledWith(expect.anything(), 'org-1', ID, 's');
  });

  it.each([null, 'space_admin'])('refuses a person whose organisation role is %s', async (orgRole) => {
    getUser.mockResolvedValue({ orgId: 'org-1', orgRole });
    expect(location(await callback('?code=c&state=s'))).toContain('error=slack_forbidden');
    expect(finish).not.toHaveBeenCalled();
  });

  it('refuses a state that was already used', async () => {
    consume.mockResolvedValue(false);
    expect(location(await callback('?code=c&state=s'))).toContain('error=slack_state');
    expect(finish).not.toHaveBeenCalled();
  });

  it('shows an error when Slack refuses the code', async () => {
    finish.mockResolvedValue(false);
    expect(location(await callback('?code=c&state=s'))).toContain('error=slack_token');
    expect(saveHome).not.toHaveBeenCalled();
  });

  it('reports a denied approval', async () => {
    expect(location(await callback('?error=access_denied'))).toContain('error=slack_denied');
  });
});

describe('POST /apps/:id/events', () => {
  it('hands the address, headers and raw body to the handler', async () => {
    handleEvent.mockResolvedValue({ status: 200, body: { ok: true } });
    const res = await app.request(`/apps/${ID}/events`, {
      method: 'POST',
      body: '{"a":1}',
      headers: { 'x-slack-request-timestamp': '1', 'x-slack-signature': 'v0=z' },
    });
    expect(res.status).toBe(200);
    expect(handleEvent).toHaveBeenCalledWith(expect.anything(), {
      connectionId: ID,
      timestamp: '1',
      signature: 'v0=z',
      rawBody: '{"a":1}',
    });
  });

  it("passes the handler's refusal on", async () => {
    handleEvent.mockResolvedValue({ status: 403, body: { error: 'Invalid signature' } });
    const res = await app.request(`/apps/${ID}/events`, { method: 'POST', body: '{}' });
    expect(res.status).toBe(403);
  });
});

describe('POST /apps/:id/interactions', () => {
  it('answers a signed tap with an empty 200 and hands over the address, headers and raw body', async () => {
    handleInteraction.mockResolvedValue({ status: 200, body: {} });
    const res = await app.request(`/apps/${ID}/interactions`, {
      method: 'POST',
      body: 'payload=%7B%7D',
      headers: { 'x-slack-request-timestamp': '1', 'x-slack-signature': 'v0=z' },
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
    expect(handleInteraction).toHaveBeenCalledWith(expect.anything(), {
      connectionId: ID,
      timestamp: '1',
      signature: 'v0=z',
      rawBody: 'payload=%7B%7D',
    });
  });

  it('refuses a call without the signature headers', async () => {
    handleInteraction.mockResolvedValue({ status: 403, body: { error: 'Invalid signature' } });
    const res = await app.request(`/apps/${ID}/interactions`, { method: 'POST', body: 'payload=%7B%7D' });
    expect(res.status).toBe(403);
    expect(handleInteraction).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ timestamp: '', signature: '' }),
    );
  });

  it('answers 404 for an unknown app', async () => {
    handleInteraction.mockResolvedValue({ status: 404, body: { error: 'Not found' } });
    const res = await app.request(`/apps/${ID}/interactions`, { method: 'POST', body: '' });
    expect(res.status).toBe(404);
  });
});
