import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';

const sendEmail = vi.fn();
const getOrg = vi.fn();
const getUserById = vi.fn();
const getSpace = vi.fn();
const createInvite = vi.fn();
const getPendingInvite = vi.fn();
const getInviteByToken = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));
vi.mock('../services/mailer.js', () => ({ sendEmail }));
vi.mock('../db/lib/system-settings.js', () => ({
  getAppName: async () => 'ChannelOps',
  getLogoUrl: async () => null,
}));
vi.mock('../repositories/orgs.js', async (importOriginal) => ({ ...(await importOriginal<object>()), getOrg }));
vi.mock('../repositories/users.js', async (importOriginal) => ({ ...(await importOriginal<object>()), getUserById }));
vi.mock('../repositories/spaces.js', async (importOriginal) => ({ ...(await importOriginal<object>()), getSpace }));
vi.mock('../repositories/team.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createInvite,
  getPendingInvite,
  getInviteByToken,
}));

const { teamRoute } = await import('../routes/team.js');
const app = new Hono().route('/api/team', teamRoute);
const SPACE = '66666666-6666-4666-8666-666666666666';

const sendInvite = () =>
  app.request('/api/team/invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'new@example.com', spaces: [{ spaceId: SPACE, role: 'space_viewer' }] }),
  });

const linkInEmail = () => /https?:\/\/\S+\/invite\/\S+/.exec(sendEmail.mock.calls[0]?.[0].text as string)?.[0];

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('CHANNELOPS_BASE_DOMAIN', 'platform.example');
  getOrg.mockResolvedValue({
    id: 'org-1',
    name: 'Acme',
    slug: 'acme-1-abc123',
    plan: 'seat',
    customDomain: 'portal.acme.test',
    displayName: null,
    emailFromName: null,
  });
  getUserById.mockResolvedValue({ name: 'Dana' });
  getSpace.mockResolvedValue({ id: SPACE, name: 'Ops' });
  createInvite.mockResolvedValue({ id: 'inv-1' });
});

afterEach(() => vi.unstubAllEnvs());

describe('the link in an invite email', () => {
  it('uses the platform address, not a company subdomain or custom domain', async () => {
    vi.stubEnv('WEB_APP_URL', 'https://app.platform.example');
    expect((await sendInvite()).status).toBe(201);
    expect(linkInEmail()).toMatch(/^https:\/\/app\.platform\.example\/invite\/[0-9a-f]{64}/);
  });

  it('follows WEB_APP_URL when the platform address changes', async () => {
    vi.stubEnv('WEB_APP_URL', 'https://new-home.example.org/');
    await sendInvite();
    expect(linkInEmail()).toMatch(/^https:\/\/new-home\.example\.org\/invite\//);
  });

  it('uses the platform address when an invite is sent again', async () => {
    vi.stubEnv('WEB_APP_URL', 'https://app.platform.example');
    getPendingInvite.mockResolvedValue({
      id: 'inv-1',
      email: 'new@example.com',
      token: 'a'.repeat(64),
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    getInviteByToken.mockResolvedValue({ inviteSpaces: [{ name: 'Ops', role: 'space_viewer' }] });
    expect((await app.request('/api/team/invites/inv-1/resend', { method: 'POST' })).status).toBe(200);
    expect(linkInEmail()).toBe(`https://app.platform.example/invite/${'a'.repeat(64)}`);
  });
});
