import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
const realGenerate = (userId: string, spaceId: string): string =>
  Buffer.from(`${userId}:${Date.now()}:${spaceId}:sig`).toString('base64url');

const getSession = vi.fn();
const consume = vi.fn();
const exchange = vi.fn();
const getUser = vi.fn();
const remember = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../auth.js', () => ({ getAuth: () => ({ api: { getSession } }) }));
vi.mock('../lib/oauth-state.js', () => ({ generateOAuthState: () => 's', consumeOAuthState: consume }));
vi.mock('../repositories/users.js', async (orig) => ({ ...(await orig<object>()), getUserById: getUser }));
vi.mock('../services/slack-connector.js', async (orig) => ({ ...(await orig<object>()), exchangeSlackCode: exchange }));
vi.mock('../services/channel-home.js', () => ({ rememberHomeSpaceFromState: remember }));

const { slackRoute } = await import('../routes/connectors/slack.js');
const app = new Hono().route('/api/connectors/slack', slackRoute);

beforeEach(() => {
  vi.resetAllMocks();
  getSession.mockResolvedValue({ user: { id: 'user-1' } });
  getUser.mockResolvedValue({ orgId: 'org-1', orgRole: 'org_admin' });
  exchange.mockResolvedValue({ connectionId: 'conn-1' });
  consume.mockResolvedValue(true);
});

describe('Slack OAuth callback and the home space', () => {
  it('hands the verified state to the home-space step for the new connection', async () => {
    const state = realGenerate('user-1', '9b1d2c30-aaaa-4bbb-8ccc-ddddeeeeffff');
    const res = await app.request(`/api/connectors/slack/callback?code=c&state=${state}`);
    expect(res.headers.get('location')).toContain('connected=slack&id=conn-1');
    expect(remember).toHaveBeenCalledWith(expect.anything(), 'org-1', 'conn-1', state);
  });

  it('still reports the workspace as connected when the home-space step fails', async () => {
    remember.mockRejectedValue(new Error('meta update failed'));
    const res = await app.request('/api/connectors/slack/callback?code=c&state=s');
    expect(res.headers.get('location')).toContain('connected=slack&id=conn-1');
  });

  it('does not reach it when the code exchange fails', async () => {
    exchange.mockRejectedValue(new Error('bad code'));
    await app.request('/api/connectors/slack/callback?code=c&state=s');
    expect(remember).not.toHaveBeenCalled();
  });
});
