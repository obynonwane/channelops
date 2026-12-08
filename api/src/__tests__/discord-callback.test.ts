import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const getSession = vi.fn();
const getUser = vi.fn();
const exchange = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../auth.js', () => ({ getAuth: () => ({ api: { getSession } }) }));
vi.mock('../lib/oauth-state.js', () => ({ generateOAuthState: () => 's', verifyOAuthState: () => true }));
vi.mock('../repositories/users.js', async (orig) => ({ ...(await orig<object>()), getUserById: getUser }));
vi.mock('../services/discord-connector.js', async (orig) => ({
  ...(await orig<object>()),
  exchangeDiscordCode: exchange,
}));

const { discordRoute } = await import('../routes/connectors/discord.js');
const app = new Hono().route('/api/connectors/discord', discordRoute);
const callback = () => app.request('/api/connectors/discord/callback?code=c&state=s');
const location = (res: Response) => res.headers.get('location') ?? '';

beforeEach(() => {
  vi.resetAllMocks();
  getSession.mockResolvedValue({ user: { id: 'user-1' } });
  getUser.mockResolvedValue({ orgId: 'org-1', orgRole: 'org_admin' });
  exchange.mockResolvedValue({ connectionId: 'conn-1' });
});

describe('Discord OAuth callback', () => {
  it('connects the server for an Org Admin', async () => {
    expect(location(await callback())).toContain('connected=discord&id=conn-1');
  });

  it.each([null, 'space_admin'])('refuses a user whose organisation role is %s', async (orgRole) => {
    getUser.mockResolvedValue({ orgId: 'org-1', orgRole });
    expect(location(await callback())).toContain('error=discord_forbidden');
    expect(exchange).not.toHaveBeenCalled();
  });
});
