/**
 * Starting Slack or Discord from a space puts that space in the signed OAuth state; a space the person cannot add
 * channels to is refused. Requires a live DATABASE_URL (a throwaway user and organisation are created and removed).
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers } from '../db/index.js';
import { readOAuthStateSpace } from '../lib/oauth-state-space.js';
import { verifyOAuthState } from '../lib/oauth-state.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
  channelDispatchQueue: { add: vi.fn() },
}));

const EMAIL = `vitest-conhome-${Date.now()}@example.com`;
const PASSWORD = 'Test!Password1234';

let cookie = '';
let userId = '';
let orgId = '';
let spaceId = '';

const install = async (platform: 'slack' | 'discord', query: string): Promise<Response> =>
  app.fetch(
    new Request(`http://localhost/api/connectors/${platform}/install${query}`, {
      headers: { Cookie: cookie },
      redirect: 'manual',
    }),
  );

const stateOf = (res: Response): string => new URL(res.headers.get('location') ?? '').searchParams.get('state') ?? '';

beforeAll(async () => {
  vi.stubEnv('SLACK_CLIENT_ID', 'cid');
  vi.stubEnv('SLACK_CLIENT_SECRET', 'secret');
  vi.stubEnv('DISCORD_CLIENT_ID', 'cid');
  vi.stubEnv('DISCORD_CLIENT_SECRET', 'secret');
  vi.stubEnv('DISCORD_BOT_TOKEN', 'bot-token');
  const res = await app.fetch(
    new Request('http://localhost/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD, name: 'Connector Home' }),
    }),
  );
  expect(res.status, 'sign-up').toBe(200);
  userId = ((await res.json()) as { user: { id: string } }).user.id;
  const token = (res.headers.get('set-cookie') ?? '').match(/better-auth\.session_token=([^;,\s]+)/)?.[1];
  cookie = `better-auth.session_token=${token}`;
  for (let i = 0; i < 100 && !orgId; i++) {
    orgId = (await getDb().query.users.findFirst({ where: eq(users.id, userId) }))?.orgId ?? '';
    if (!orgId) await new Promise((r) => setTimeout(r, 200));
  }
  spaceId = (await getDb().query.spaces.findFirst({ where: eq(spaces.orgId, orgId) }))?.id ?? '';
}, 40_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  const db = getDb();
  if (orgId) {
    await db.delete(spaceMembers).where(eq(spaceMembers.userId, userId));
    await db.delete(spaces).where(eq(spaces.orgId, orgId));
    await db.delete(users).where(eq(users.orgId, orgId));
    await db.delete(orgs).where(eq(orgs.id, orgId));
  }
  await db.delete(baSession).where(eq(baSession.userId, userId));
  await db.delete(baUser).where(eq(baUser.id, userId));
});

describe.each(['slack', 'discord'] as const)('%s install', (platform) => {
  it('carries the space it was started from in a state that verifies for the person', async () => {
    const res = await install(platform, `?spaceId=${spaceId}`);
    expect(res.status).toBe(302);
    const state = stateOf(res);
    expect(verifyOAuthState(state, userId)).toBe(true);
    expect(readOAuthStateSpace(state)).toBe(spaceId);
  });

  it('still works with no space', async () => {
    const res = await install(platform, '');
    expect(res.status).toBe(302);
    expect(readOAuthStateSpace(stateOf(res))).toBeNull();
  });

  it('refuses a space that is not in the organisation, and a bad id', async () => {
    expect((await install(platform, '?spaceId=00000000-0000-4000-8000-000000000000')).status).toBe(400);
    expect((await install(platform, '?spaceId=nope')).status).toBe(400);
  });

  it('refuses a space that has been archived', async () => {
    const [old] = await getDb()
      .insert(spaces)
      .values({ orgId, name: `Old ${platform}`, createdBy: userId, status: 'archived' })
      .returning({ id: spaces.id });
    expect((await install(platform, `?spaceId=${old!.id}`)).status).toBe(400);
  });
});
