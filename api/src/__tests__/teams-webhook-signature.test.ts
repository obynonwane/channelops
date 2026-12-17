/** With a Teams bot secret set, the Teams webhook refuses any message that is not signed with it. */
import { describe, it, expect, vi } from 'vitest';

vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-for-teams-signature-tests');
vi.stubEnv('TEAMS_BOT_SECRET', Buffer.from('teams-bot-secret').toString('base64'));

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const { app } = await import('../app.js');
const { createHmac } = await import('node:crypto');

const post = (body: string, authorization?: string) =>
  app.request('/webhooks/teams', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(authorization && { Authorization: authorization }) },
    body,
  });
const sign = (body: string, secret = 'teams-bot-secret') =>
  `HMAC ${createHmac('sha256', Buffer.from(secret)).update(body).digest('base64')}`;

const message = JSON.stringify({ type: 'message' });

describe('POST /webhooks/teams signature', () => {
  it('refuses a message with no signature', async () => {
    expect((await post(message)).status).toBe(401);
  });

  it('refuses a message signed with another secret', async () => {
    expect((await post(message, sign(message, 'someone-else'))).status).toBe(401);
  });

  it('accepts a message signed with the bot secret', async () => {
    expect((await post(message, sign(message))).status).toBe(200);
  });
});
