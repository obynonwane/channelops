import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const getSession = vi.fn();
const getUser = vi.fn();
const exchange = vi.fn();
const remember = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../auth.js', () => ({ getAuth: () => ({ api: { getSession } }) }));
vi.mock('../lib/oauth-state.js', () => ({ generateOAuthState: () => 's', verifyOAuthState: () => true }));
vi.mock('../repositories/users.js', async (orig) => ({ ...(await orig<object>()), getUserById: getUser }));
vi.mock('../services/discord-connector.js', async (orig) => ({
  ...(await orig<object>()),
  exchangeDiscordCode: exchange,
}));
vi.mock('../services/channel-home.js', () => ({ rememberHomeSpaceFromState: remember }));

const { discordRoute } = await import('../routes/connectors/discord.js');
const app = new Hono().route('/api/connectors/discord', discordRoute);
const callback = () => app.request('/api/connectors/discord/callback?code=c&state=the-state');
const location = (res: Response) => res.headers.get('location') ?? '';

beforeEach(() => {
  vi.resetAllMocks();
  getSession.mockResolvedValue({ user: { id: 'user-1' } });
  getUser.mockResolvedValue({ orgId: 'org-1', orgRole: 'org_admin' });
  exchange.mockResolvedValue({ connectionId: 'conn-1' });
});

describe('Discord OAuth callback and the home space', () => {
  it('hands the state to the home-space step for the new connection', async () => {
    expect(location(await callback())).toContain('connected=discord&id=conn-1');
    expect(remember).toHaveBeenCalledWith(expect.anything(), 'org-1', 'conn-1', 'the-state');
  });

  it('still reports the server as connected when the home-space step fails', async () => {
    remember.mockRejectedValue(new Error('meta update failed'));
    expect(location(await callback())).toContain('connected=discord&id=conn-1');
  });

  it('does not reach it when the code exchange fails', async () => {
    exchange.mockRejectedValue(new Error('bad code'));
    await callback();
    expect(remember).not.toHaveBeenCalled();
  });
});
