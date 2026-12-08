import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const getSession = vi.fn();
const consume = vi.fn();
const exchange = vi.fn();
const getUser = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../auth.js', () => ({ getAuth: () => ({ api: { getSession } }) }));
vi.mock('../lib/oauth-state.js', () => ({ generateOAuthState: () => 's', consumeOAuthState: consume }));
vi.mock('../repositories/users.js', async (orig) => ({
  ...(await orig<object>()),
  getUserById: getUser,
}));
vi.mock('../services/slack-connector.js', async (orig) => ({
  ...(await orig<object>()),
  exchangeSlackCode: exchange,
}));

const { slackRoute } = await import('../routes/connectors/slack.js');
const app = new Hono().route('/api/connectors/slack', slackRoute);
const callback = (query: string) => app.request(`/api/connectors/slack/callback${query}`);
const location = (res: Response) => res.headers.get('location') ?? '';

beforeEach(() => {
  vi.resetAllMocks();
  getSession.mockResolvedValue({ user: { id: 'user-1' } });
  getUser.mockResolvedValue({ orgId: 'org-1', orgRole: 'org_admin' });
  exchange.mockResolvedValue({ connectionId: 'conn-1' });
  consume.mockResolvedValue(true);
});

describe('Slack OAuth callback', () => {
  it.each([null, 'space_admin'])(
    'refuses a user whose organisation role is %s, without exchanging the code',
    async (orgRole) => {
      getUser.mockResolvedValue({ orgId: 'org-1', orgRole });
      expect(location(await callback('?code=c&state=s'))).toContain('error=slack_forbidden');
      expect(exchange).not.toHaveBeenCalled();
    },
  );

  it('connects the workspace for a fresh state', async () => {
    expect(location(await callback('?code=c&state=s'))).toContain('connected=slack&id=conn-1');
    expect(consume).toHaveBeenCalledWith(expect.anything(), 's', 'user-1');
  });

  it('refuses a state that was already used, without exchanging the code', async () => {
    consume.mockResolvedValueOnce(false);
    expect(location(await callback('?code=c&state=s'))).toContain('error=slack_state');
    expect(exchange).not.toHaveBeenCalled();
  });
});
