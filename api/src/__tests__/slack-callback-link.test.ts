import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const getSession = vi.fn();
const consume = vi.fn();
const connect = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../auth.js', () => ({ getAuth: () => ({ api: { getSession } }) }));
vi.mock('../lib/oauth-state.js', () => ({ generateOAuthState: () => 's', consumeOAuthState: consume }));
vi.mock('../services/slack-install-links.js', async (orig) => ({ ...(await orig<object>()), connectViaLink: connect }));

const { slackRoute } = await import('../routes/connectors/slack.js');
const app = new Hono().route('/api/connectors/slack', slackRoute);
const callback = (query: string) => app.request(`/api/connectors/slack/callback?${query}`);

beforeEach(() => {
  vi.resetAllMocks();
});

describe('Slack callback for an install that began with a link', () => {
  it('connects without a ChannelOps session and shows the done page with the workspace name', async () => {
    connect.mockResolvedValue({ ok: true, connectionId: 'c1', workspaceName: 'Acme Slack' });
    const res = await callback('code=abc&state=link.secret-1');
    expect(connect).toHaveBeenCalledWith(expect.anything(), 'abc', 'secret-1');
    expect(getSession).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
    expect(res.headers.get('location')).toContain('/slack-install-done?status=done&workspace=Acme%20Slack');
  });

  it('shows the failed page when the link cannot be used or Slack refuses the code', async () => {
    connect.mockResolvedValue({ ok: false });
    const res = await callback('code=abc&state=link.secret-1');
    expect(res.headers.get('location')).toContain('/slack-install-done?status=failed');
  });

  it('shows the failed page, not an error, when something unexpected goes wrong', async () => {
    connect.mockRejectedValue(new Error('database down'));
    const res = await callback('code=abc&state=link.secret-1');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('/slack-install-done?status=failed');
  });

  it('shows the failed page, and uses nothing, when the admin says no in Slack', async () => {
    const res = await callback('error=access_denied&state=link.secret-1');
    expect(connect).not.toHaveBeenCalled();
    expect(res.headers.get('location')).toContain('/slack-install-done?status=failed');
  });

  it('leaves the signed-in flow alone for any other state', async () => {
    getSession.mockResolvedValue(null);
    const res = await callback('code=abc&state=a-state-from-a-session-sign-in');
    expect(connect).not.toHaveBeenCalled();
    expect(getSession).toHaveBeenCalled();
    expect(res.headers.get('location')).toContain('/sign-in');
  });
});
