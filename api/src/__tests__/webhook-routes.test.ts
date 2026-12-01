import { describe, it, expect, vi } from 'vitest';

const handleMattermostInbound = vi.fn();
const handleRocketchatInbound = vi.fn();

vi.mock('../routes/connectors/mattermost.js', async (orig) => ({
  ...(await orig<object>()),
  handleMattermostInbound,
}));
vi.mock('../routes/connectors/rocketchat.js', async (orig) => ({
  ...(await orig<object>()),
  handleRocketchatInbound,
}));

describe('POST /webhooks/mattermost and /webhooks/rocketchat', () => {
  it.each([
    ['/webhooks/mattermost', handleMattermostInbound],
    ['/webhooks/rocketchat', handleRocketchatInbound],
  ])('answers 401 on %s when the secret check fails, 200 when it passes', async (path, handler) => {
    const { app } = await import('../app.js');
    handler.mockResolvedValueOnce(false);
    expect((await app.request(path, { method: 'POST', body: 'x' })).status).toBe(401);
    handler.mockResolvedValueOnce(true);
    expect((await app.request(path, { method: 'POST', body: 'x' })).status).toBe(200);
  });
});
