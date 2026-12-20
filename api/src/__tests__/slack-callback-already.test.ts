import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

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
  consume.mockResolvedValue(true);
});

describe('Slack callback for a workspace that is already connected', () => {
  it('adds already=1 and keeps the home space it has', async () => {
    exchange.mockResolvedValue({ connectionId: 'conn-1', already: true });
    const res = await app.request('/api/connectors/slack/callback?code=c&state=s');
    expect(res.headers.get('location')).toContain('connected=slack&id=conn-1&already=1');
    expect(remember).not.toHaveBeenCalled();
  });

  it('does not add it for a new workspace', async () => {
    exchange.mockResolvedValue({ connectionId: 'conn-2', already: false });
    const res = await app.request('/api/connectors/slack/callback?code=c&state=s');
    expect(res.headers.get('location')).not.toContain('already');
    expect(remember).toHaveBeenCalled();
  });
});
