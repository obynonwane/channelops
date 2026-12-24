import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { inArray } from 'drizzle-orm';
import { app } from '../app.js';
import { getDb } from '../database.js';
import { slackInstallLinks } from '../db/index.js';
import { signUpTestOrg, addTestMember, removeTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const mail = vi.hoisted(() => ({ configured: vi.fn(), send: vi.fn() }));
vi.mock('../services/mailer.js', async (orig) => ({
  ...(await orig<object>()),
  emailConfigured: mail.configured,
  sendEmail: mail.send,
}));

const db = getDb();
let mine: TestOrg;
let other: TestOrg;
let viewer: TestMember;
const PATH = '/api/connectors/slack';
const secretOf = (url: string) => url.split('/').pop() as string;

beforeAll(async () => {
  vi.stubEnv('SLACK_CLIENT_ID', 'client-id');
  mine = await signUpTestOrg('silr-a');
  other = await signUpTestOrg('silr-b');
  viewer = await addTestMember(mine, 'silr-v', 'space_viewer');
});

afterEach(async () => {
  vi.resetAllMocks();
  await db.delete(slackInstallLinks).where(inArray(slackInstallLinks.orgId, [mine.orgId, other.orgId]));
});

afterAll(async () => {
  await viewer.remove();
  await removeTestOrg(mine);
  await removeTestOrg(other);
});

async function makeLink(org: TestOrg = mine, body: unknown = {}) {
  const res = await org.call('POST', `${PATH}/install-links`, body);
  return { res, json: (await res.json()) as { id: string; url: string; expiresAt: string; error?: string } };
}

describe('Slack install links: routes', () => {
  it('makes a link for an Org Owner and answers its id, address and expiry', async () => {
    const { res, json } = await makeLink(mine, { spaceId: mine.spaceId });
    expect(res.status).toBe(201);
    expect(json.url).toContain('/api/connectors/slack/install-link/');
    expect(new Date(json.expiresAt).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
  });

  it('refuses a person who is not an Org Owner or Org Admin', async () => {
    const res = await viewer.call('POST', `${PATH}/install-links`, {});
    expect(res.status).toBe(403);
    expect((await viewer.call('GET', `${PATH}/install-links`)).status).toBe(403);
  });

  it('refuses a Space of another organisation', async () => {
    const { res } = await makeLink(mine, { spaceId: other.spaceId });
    expect(res.status).toBe(400);
  });

  it('says to cancel one at the sixth waiting link', async () => {
    for (let i = 0; i < 5; i++) expect((await makeLink()).res.status).toBe(201);
    const sixth = await makeLink();
    expect(sixth.res.status).toBe(409);
    expect(sixth.json.error).toContain('Cancel one');
  });

  it('lists waiting links without any secret, and never another organisation’s', async () => {
    await makeLink(mine);
    await makeLink(other);
    const res = await mine.call('GET', `${PATH}/install-links`);
    const body = (await res.json()) as { links: Record<string, unknown>[]; total: number };
    expect(body.links).toHaveLength(1);
    expect(body.total).toBe(1);
    expect(JSON.stringify(body)).not.toMatch(/token|secret|install-link\//);
  });

  it('cancels a link, and answers 404 for one that is not this organisation’s', async () => {
    const made = await makeLink(other);
    expect((await mine.call('DELETE', `${PATH}/install-links/${made.json.id}`)).status).toBe(404);
    expect((await other.call('DELETE', `${PATH}/install-links/${made.json.id}`)).status).toBe(200);
    expect((await other.call('DELETE', `${PATH}/install-links/${made.json.id}`)).status).toBe(404);
  });

  it('sends a person with a live link on to Slack, with no sign-in', async () => {
    const made = await makeLink();
    const res = await app.request(`${PATH}/install-link/${secretOf(made.json.url)}`);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toMatch(/^https:\/\/slack\.com\/oauth\/v2\/authorize\?/);
    expect(decodeURIComponent(res.headers.get('location') ?? '')).toContain(`state=link.${secretOf(made.json.url)}`);
  });

  it('sends a person with a cancelled or unknown link to the expired page', async () => {
    const made = await makeLink();
    await mine.call('DELETE', `${PATH}/install-links/${made.json.id}`);
    for (const secret of [secretOf(made.json.url), 'not-a-real-secret']) {
      const res = await app.request(`${PATH}/install-link/${secret}`);
      expect(res.headers.get('location')).toContain('/slack-install-done?status=expired');
    }
  });
});

describe('Slack install request by email', () => {
  const request = { adminEmail: 'admin@example.com', workspaceName: 'Acme' };

  it('emails a link of the same kind and answers ok', async () => {
    mail.configured.mockReturnValue(true);
    mail.send.mockResolvedValue('id');
    const res = await mine.call('POST', `${PATH}/install-request`, request);
    expect(res.status).toBe(200);
    expect(mail.send.mock.calls[0]?.[0].html).toContain('/api/connectors/slack/install-link/');
    expect(
      ((await (await mine.call('GET', `${PATH}/install-links`)).json()) as { links: unknown[] }).links,
    ).toHaveLength(1);
  });

  it('says so when email is not set up, and makes no link', async () => {
    mail.configured.mockReturnValue(false);
    const res = await mine.call('POST', `${PATH}/install-request`, request);
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toContain('email is not set up');
    expect(
      ((await (await mine.call('GET', `${PATH}/install-links`)).json()) as { links: unknown[] }).links,
    ).toHaveLength(0);
  });

  it('says so when the email could not be sent, and cancels the link it made', async () => {
    mail.configured.mockReturnValue(true);
    mail.send.mockRejectedValue(new Error('provider down'));
    const res = await mine.call('POST', `${PATH}/install-request`, request);
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: string }).error).toContain('could not send the email');
    expect(
      ((await (await mine.call('GET', `${PATH}/install-links`)).json()) as { links: unknown[] }).links,
    ).toHaveLength(0);
  });
});
