import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  agentTriggerRules,
  channelSpaceAssignments,
  channels,
  orgInvites,
  orgs,
  platformConnections,
} from '../db/index.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;

const setPlan = (plan: string) => db.update(orgs).set({ plan }).where(eq(orgs.id, org.orgId));

beforeAll(async () => {
  org = await signUpTestOrg('no-plan-limits');
  // An old trial org with every old cap set to one: nothing may refuse it any more.
  await db
    .update(orgs)
    .set({ plan: 'trial', planOverrideChannels: 1, planOverrideSeats: 1, planOverrideSpaces: 1 })
    .where(eq(orgs.id, org.orgId));
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await db.delete(orgInvites).where(eq(orgInvites.orgId, org.orgId));
  await db.delete(agentTriggerRules).where(eq(agentTriggerRules.orgId, org.orgId));
  await db.delete(channelSpaceAssignments).where(eq(channelSpaceAssignments.assignedBy, org.userId));
  await removeTestOrg(org);
});

describe('channels, seats and Spaces have no cap', () => {
  it('connects the 301st channel', async () => {
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform: 'slack', name: 'cap test' })
      .returning();
    const rows = Array.from({ length: 300 }, (_, i) => ({
      orgId: org.orgId,
      platformConnectionId: conn!.id,
      platform: 'slack',
      externalId: `C${i}`,
      name: `c${i}`,
    }));
    await db.insert(channels).values(rows);
    const [extra] = await db
      .insert(channels)
      .values({ orgId: org.orgId, platformConnectionId: conn!.id, platform: 'slack', externalId: 'C300', name: 'c300' })
      .returning();
    const res = await org.call('POST', `/api/channels/${extra!.id}/assign`, { spaceId: org.spaceId });
    expect(res.status).toBe(201);
  });

  it('invites a person past the old seat cap', async () => {
    const res = await org.call('POST', '/api/team/invite', { email: `extra-${Date.now()}@example.com` });
    expect(res.status).toBe(201);
  });

  it('creates a second Space', async () => {
    const res = await org.call('POST', '/api/spaces', { name: 'Second space' });
    expect(res.status).toBe(201);
  });
});

describe('features that used to need a higher plan work on a trial org', () => {
  it('changes the display name', async () => {
    const res = await org.call('PATCH', '/api/branding', { displayName: 'Acme' });
    expect(res.status).toBe(200);
  });

  it('changes the email sending domain settings without a plan message', async () => {
    const res = await org.call('POST', '/api/branding/email-domain', { domain: 'mail.no-plan-limits.test' });
    expect([402, 403]).not.toContain(res.status);
  });

  it('creates an agent trigger', async () => {
    const res = await org.call('POST', '/api/agent-triggers', {
      name: 'Pager',
      source: 'pagerduty',
      spaceId: org.spaceId,
    });
    expect(res.status).toBe(201);
  });

  it('turns on the message archive', async () => {
    const res = await org.call('PATCH', '/api/archive/settings', { enabled: true });
    expect(res.status).toBe(200);
  });

  it('reads and changes the Telegram bot branding', async () => {
    const get = await org.call('GET', '/api/connectors/telegram/branding');
    expect(get.status).toBe(200);
    const patch = await org.call('PATCH', '/api/connectors/telegram/branding', {
      displayName: 'Acme',
      aboutText: 'Hi',
    });
    expect(patch.status).toBe(200);
  });

  it('accepts an own Telegram bot token (the token itself is then checked)', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ ok: false, description: 'Unauthorized' }), { status: 401 })),
    );
    const res = await org.call('POST', '/api/connectors/telegram/connect-custom-bot', { botToken: '123:bad' });
    expect([402, 403]).not.toContain(res.status);
    vi.unstubAllGlobals();
  });

  it('uses the organisation subdomain for links on every plan', async () => {
    const { orgBaseUrl } = await import('../lib/org-url.js');
    vi.stubEnv('NODE_ENV', 'production');
    expect(orgBaseUrl({ slug: 'acme', plan: 'seat' })).toMatch(/^https:\/\/acme\./);
    expect(orgBaseUrl({ slug: 'acme', plan: 'trial' })).toMatch(/^https:\/\/acme\./);
    vi.unstubAllEnvs();
  });
});

describe('Enterprise features still need Enterprise', () => {
  it('refuses a custom domain on a seat plan', async () => {
    await setPlan('seat');
    const res = await org.call('PATCH', '/api/branding', { customDomain: 'portal.no-plan-limits.test' });
    expect(res.status).toBe(402);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/Enterprise/);
  });

  it('allows a custom domain on Enterprise', async () => {
    await setPlan('enterprise');
    const res = await org.call('PATCH', '/api/branding', { customDomain: 'portal.no-plan-limits.test' });
    expect(res.status).toBe(200);
  });
});

describe('review fixes', () => {
  it('a seat org keeps the shared sender address in production', async () => {
    const { orgFromEmail } = await import('../lib/org-url.js');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('EMAIL_FROM', 'noreply@shared.test');
    expect(orgFromEmail({ slug: 'acme', plan: 'seat' })).toBe('noreply@shared.test');
    vi.unstubAllEnvs();
  });

  it('a checkout never moves an Enterprise org to the seat plan', async () => {
    await setPlan('enterprise');
    const start = await org.call('POST', '/api/billing/checkout', { plan: 'pro', period: 'monthly' });
    const code = new URL(((await start.json()) as { url: string }).url).searchParams.get('session');
    const done = await org.call('POST', '/api/billing/checkout/confirm', { code });
    expect(done.status).toBe(200);
    const row = await db.query.orgs.findFirst({ where: eq(orgs.id, org.orgId) });
    expect(row?.plan).toBe('enterprise');
  });
});

describe('plan messages name no old tier', () => {
  it.each(['Starter', 'Pro plan', 'Growth', 'Scale'])('a refusal never says %s', async (tier) => {
    await setPlan('seat');
    const res = await org.call('PATCH', '/api/branding', { customDomain: 'portal.no-plan-limits.test' });
    const body = (await res.json()) as { error: string };
    expect(body.error).not.toContain(tier);
  });
});
