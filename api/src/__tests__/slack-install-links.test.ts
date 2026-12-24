import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import { slackInstallLinks, platformConnections, users } from '../db/index.js';
import { signUpTestOrg, removeTestOrg } from './helpers/test-org.js';

const exchange = vi.hoisted(() => vi.fn());
vi.mock('../services/slack-connector.js', async (orig) => ({ ...(await orig<object>()), exchangeSlackCode: exchange }));

const {
  createInstallLink,
  cancelInstallLink,
  connectViaLink,
  hashLinkSecret,
  isInstallLinkLive,
  linkSecretFromState,
  linkStateFor,
  MAX_WAITING_LINKS,
} = await import('../services/slack-install-links.js');
const { listSlackInstallLinksPage, claimSlackInstallLink } = await import('../repositories/slack-install-links.js');

const db = getDb();
let mine: Awaited<ReturnType<typeof signUpTestOrg>>;
let other: Awaited<ReturnType<typeof signUpTestOrg>>;
const secretOf = (url: string) => url.split('#')[1] as string;

beforeAll(async () => {
  vi.stubEnv('SLACK_CLIENT_ID', 'client-id');
  vi.stubEnv('SLACK_CLIENT_SECRET', 'client-secret');
  mine = await signUpTestOrg('sil-a');
  other = await signUpTestOrg('sil-b');
});

afterEach(async () => {
  await db.delete(slackInstallLinks).where(inArray(slackInstallLinks.orgId, [mine.orgId, other.orgId]));
});

afterAll(async () => {
  await removeTestOrg(mine);
  await removeTestOrg(other);
});

describe('Slack install links: creating', () => {
  it('stores only a hash of the secret and a 7 day expiry', async () => {
    const org = mine;
    const made = await createInstallLink(db, org, org.spaceId);
    if (!made.ok) throw new Error('expected a link');
    const secret = secretOf(made.url);
    const [row] = await db.select().from(slackInstallLinks).where(eq(slackInstallLinks.id, made.id));
    expect(row?.tokenHash).toBe(hashLinkSecret(secret));
    expect(JSON.stringify(row)).not.toContain(secret);
    expect(row?.spaceId).toBe(org.spaceId);
    const days = ((row?.expiresAt.getTime() ?? 0) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);
  });

  it('refuses a sixth waiting link and says to cancel one', async () => {
    const org = mine;
    for (let i = 0; i < MAX_WAITING_LINKS; i++) expect((await createInstallLink(db, org, null)).ok).toBe(true);
    const sixth = await createInstallLink(db, org, null);
    expect(sixth).toEqual({ ok: false, status: 409, error: expect.stringContaining('Cancel one') });
  });

  it('lists waiting links of this organisation only, without any secret', async () => {
    await createInstallLink(db, mine, null);
    await createInstallLink(db, other, null);
    const { rows } = await listSlackInstallLinksPage(db, mine.orgId, { limit: 10 });
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0] ?? {})).not.toContain('tokenHash');
  });
});

describe('Slack install links: cancelling', () => {
  it('cancels one of this organisation and stops it working at once', async () => {
    const org = mine;
    const made = await createInstallLink(db, org, null);
    if (!made.ok) throw new Error('expected a link');
    expect(await isInstallLinkLive(db, secretOf(made.url))).toBe(true);
    expect(await cancelInstallLink(db, org, made.id)).toBe(true);
    expect(await isInstallLinkLive(db, secretOf(made.url))).toBe(false);
  });

  it("does not cancel another organisation's link", async () => {
    const made = await createInstallLink(db, other, null);
    if (!made.ok) throw new Error('expected a link');
    expect(await cancelInstallLink(db, mine, made.id)).toBe(false);
    expect(await isInstallLinkLive(db, secretOf(made.url))).toBe(true);
  });
});

describe('Slack install links: using', () => {
  it('works once, not twice', async () => {
    const org = mine;
    const made = await createInstallLink(db, org, null);
    if (!made.ok) throw new Error('expected a link');
    const hash = hashLinkSecret(secretOf(made.url));
    expect(await claimSlackInstallLink(db, hash)).toBeDefined();
    expect(await claimSlackInstallLink(db, hash)).toBeUndefined();
  });

  it('is refused after it expires', async () => {
    const org = mine;
    const made = await createInstallLink(db, org, null);
    if (!made.ok) throw new Error('expected a link');
    await db
      .update(slackInstallLinks)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(slackInstallLinks.id, made.id));
    expect(await isInstallLinkLive(db, secretOf(made.url))).toBe(false);
  });

  it("connects the workspace to the link's organisation, with its Space, and spends the link", async () => {
    const org = mine;
    const made = await createInstallLink(db, org, org.spaceId);
    if (!made.ok) throw new Error('expected a link');
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform: 'slack', name: 'Acme Slack', status: 'active', meta: {} })
      .returning();
    exchange.mockResolvedValue({ connectionId: conn?.id, already: false });
    const done = await connectViaLink(db, 'code', secretOf(made.url));
    expect(exchange).toHaveBeenCalledWith(expect.anything(), 'code', org.orgId);
    expect(done).toEqual({ ok: true, connectionId: conn?.id, workspaceName: 'Acme Slack' });
    const [after] = await db
      .select()
      .from(platformConnections)
      .where(eq(platformConnections.id, conn?.id as string));
    expect(after?.meta).toMatchObject({ connectedViaLink: true, homeSpaceId: org.spaceId });
    expect((await connectViaLink(db, 'code', secretOf(made.url))).ok).toBe(false);
  });

  it('gives the link back when Slack refuses the code, so the admin can try again', async () => {
    const org = mine;
    const made = await createInstallLink(db, org, null);
    if (!made.ok) throw new Error('expected a link');
    exchange.mockRejectedValueOnce(new Error('bad code'));
    expect((await connectViaLink(db, 'bad', secretOf(made.url))).ok).toBe(false);
    expect(await isInstallLinkLive(db, secretOf(made.url))).toBe(true);
  });

  it('keeps the existing connection’s Space and origin when the workspace was already connected', async () => {
    const made = await createInstallLink(db, mine, mine.spaceId);
    if (!made.ok) throw new Error('expected a link');
    const [conn] = await db
      .insert(platformConnections)
      .values({
        orgId: mine.orgId,
        platform: 'slack',
        name: 'Old Slack',
        status: 'active',
        meta: { homeSpaceId: 'keep' },
      })
      .returning();
    exchange.mockResolvedValue({ connectionId: conn?.id, already: true });
    expect((await connectViaLink(db, 'code', secretOf(made.url))).ok).toBe(true);
    const [after] = await db
      .select()
      .from(platformConnections)
      .where(eq(platformConnections.id, conn?.id as string));
    expect(after?.meta).toEqual({ homeSpaceId: 'keep' });
  });

  it('stops working when its maker is no longer an Org Owner or Org Admin, and does not reach Slack', async () => {
    const made = await createInstallLink(db, mine, null);
    if (!made.ok) throw new Error('expected a link');
    await db.update(users).set({ orgRole: null }).where(eq(users.id, mine.userId));
    try {
      exchange.mockClear();
      expect((await connectViaLink(db, 'code', secretOf(made.url))).ok).toBe(false);
      expect(exchange).not.toHaveBeenCalled();
      expect(await isInstallLinkLive(db, secretOf(made.url))).toBe(false);
    } finally {
      await db.update(users).set({ orgRole: 'org_owner' }).where(eq(users.id, mine.userId));
    }
  });

  it('stays cancelled when it is cancelled while an admin is using it and Slack then refuses the code', async () => {
    const made = await createInstallLink(db, mine, null);
    if (!made.ok) throw new Error('expected a link');
    exchange.mockImplementationOnce(async () => {
      expect(await cancelInstallLink(db, mine, made.id)).toBe(true);
      throw new Error('bad code');
    });
    expect((await connectViaLink(db, 'bad', secretOf(made.url))).ok).toBe(false);
    expect(await isInstallLinkLive(db, secretOf(made.url))).toBe(false);
  });

  it('makes no link when Slack is not set up on the server', async () => {
    vi.stubEnv('SLACK_CLIENT_ID', '');
    try {
      expect(await createInstallLink(db, mine, null)).toEqual({ ok: false, status: 503, error: expect.any(String) });
    } finally {
      vi.stubEnv('SLACK_CLIENT_ID', 'client-id');
    }
  });

  it('reads the secret only from a state that came from a link', () => {
    expect(linkSecretFromState(linkStateFor('abc'))).toBe('abc');
    expect(linkSecretFromState('a-state-from-a-session-sign-in')).toBeUndefined();
  });
});
