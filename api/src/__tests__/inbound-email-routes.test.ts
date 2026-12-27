import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  channels,
  emailThreads,
  inboundEmailAttachments,
  inboundEmailRejections,
  inboundEmails,
  monitoredMessages,
  orgEmailDomains,
  platformConnections,
} from '../db/index.js';
import { adminSessionToken, ADMIN_TEST_SECRET } from './helpers/admin-session.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';
import { getEmailProvider } from '../services/email-providers/registry.js';
import { isVerified } from '../services/inbound-email/reply-domains.js';

const getObjectBytes = vi.fn();
vi.mock('../lib/object-storage.js', async (original) => ({
  ...(await original<typeof import('../lib/object-storage.js')>()),
  getObjectBytes: (key: string) => getObjectBytes(key),
}));

const db = getDb();
const run = Math.random().toString(36).slice(2, 8);
let org: TestOrg;
let other: TestOrg;
let domainId = '';
let conversationId = '';
let cleanId = '';
let virusId = '';
let keylessId = '';
let spaceAdmin: TestMember;

beforeAll(async () => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  vi.stubEnv('INBOUND_EMAIL_DOMAIN', 'replies.shared.test');
  org = await signUpTestOrg('in-routes');
  spaceAdmin = await addTestMember(org, 'in-routes-sa', 'space_admin');
  other = await signUpTestOrg('in-routes-other');
  const [domain] = await db
    .insert(orgEmailDomains)
    .values({ orgId: org.orgId, domain: `acme-${run}.test`, provider: 'fake', providerDomainId: 'fake-main' })
    .returning();
  domainId = domain!.id;

  const [connection] = await db
    .insert(platformConnections)
    .values({ orgId: org.orgId, platform: 'email', name: 'Email' })
    .returning();
  const [channel] = await db
    .insert(channels)
    .values({
      orgId: org.orgId,
      platformConnectionId: connection!.id,
      platform: 'email',
      externalId: `ada-${run}@example.com`,
      name: 'Ada',
      monitor: true,
    })
    .returning();
  const [thread] = await db
    .insert(emailThreads)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      token: `rt${run}aaaaaaaaaaaaaaaaaaaa`.slice(0, 22),
      recipientAddress: `ada-${run}@example.com`,
      replyDomain: 'replies.shared.test',
      channelId: channel!.id,
    })
    .returning();
  const [conversation] = await db
    .insert(monitoredMessages)
    .values({ orgId: org.orgId, channelId: channel!.id, externalMsgId: `pm-${run}`, body: 'Done.' })
    .returning();
  conversationId = conversation!.id;
  const [email] = await db
    .insert(inboundEmails)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      threadId: thread!.id,
      provider: 'fake',
      providerMessageId: `pm-${run}`,
      fromAddress: `other-${run}@example.com`,
      fromMatchesRecipient: false,
      automatic: false,
      subject: 'Re: Hello',
      bodyText: 'Done.',
      quotedText: 'On Monday Ada wrote: please confirm',
      status: 'received',
      monitoredMessageId: conversationId,
      receivedAt: new Date(),
    })
    .returning();
  const file = (name: string, scan: string, r2Key: string | null) =>
    db
      .insert(inboundEmailAttachments)
      .values({
        orgId: org.orgId,
        inboundEmailId: email!.id,
        providerAttachmentId: name,
        filename: name,
        contentType: 'text/html',
        size: 6,
        scan,
        r2Key,
      })
      .returning();
  cleanId = (await file('proof "1".html', 'clean', `inbound/${org.orgId}/x`))[0]!.id;
  virusId = (await file('bad.pdf', 'infected', null))[0]!.id;
  keylessId = (await file('lost.pdf', 'clean', null))[0]!.id;
}, 60_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.delete(monitoredMessages).where(eq(monitoredMessages.orgId, org.orgId));
  await spaceAdmin.remove();
  await removeTestOrg(org);
  await removeTestOrg(other);
});

const json = async <T>(r: Response | Promise<Response>): Promise<T> => (await r).json() as Promise<T>;

describe('where replies come to', () => {
  type Status = { sharedDomain: string | null; sharedLastReplyAt: string | null; domains: Record<string, unknown>[] };

  it('says replies come to our address until the customer has their own', async () => {
    const status = await json<Status>(org.call('GET', '/api/inbound-email/status'));
    expect(status.sharedDomain).toBe('replies.shared.test');
    expect(status.sharedLastReplyAt).toEqual(expect.any(String));
    expect(status.domains).toEqual([
      expect.objectContaining({
        id: domainId,
        mode: 'shared',
        replyDomain: 'replies.shared.test',
        lastReplyAt: null,
      }),
    ]);
  });

  it('registers replies.<domain> with receiving on, then switches to it once the provider verifies it', async () => {
    const set = await org.call('POST', `/api/inbound-email/domains/${domainId}/reply-domain`);
    expect(set.status).toBe(201);
    const body = (await set.json()) as { status: string; records: { type: string; name: string }[] };
    expect(body.status).toBe('pending');
    expect(body.records).toContainEqual(expect.objectContaining({ type: 'MX', name: `replies.acme-${run}.test` }));

    const pending = await json<Status>(org.call('GET', '/api/inbound-email/status'));
    expect(pending.domains[0]).toMatchObject({ mode: 'shared', receivingStatus: 'pending' });

    const verified = await json<{ status: string }>(org.call('POST', `/api/inbound-email/domains/${domainId}/verify`));
    expect(verified.status).toBe('verified');
    const status = await json<Status>(org.call('GET', '/api/inbound-email/status'));
    expect(status.domains[0]).toMatchObject({
      mode: 'own',
      replyDomain: `replies.acme-${run}.test`,
      replySubdomain: `replies.acme-${run}.test`,
    });
  });

  it('does nothing new when set up twice', async () => {
    const again = await org.call('POST', `/api/inbound-email/domains/${domainId}/reply-domain`);
    expect(again.status).toBe(200);
    expect((await again.json()) as { status: string }).toMatchObject({ status: 'verified' });
  });

  it('refuses to check a domain that was never set up, and never reaches another organisation’s domain', async () => {
    const [bare] = await db
      .insert(orgEmailDomains)
      .values({ orgId: org.orgId, domain: `bare-${run}.test` })
      .returning();
    expect((await org.call('POST', `/api/inbound-email/domains/${bare!.id}/verify`)).status).toBe(409);
    expect((await other.call('POST', `/api/inbound-email/domains/${domainId}/verify`)).status).toBe(404);
    expect((await other.call('GET', `/api/inbound-email/domains/${domainId}/reply-domain`)).status).toBe(404);
  });

  it('says replies are off when no shared domain is set and no own domain is verified', async () => {
    await db.insert(orgEmailDomains).values({ orgId: other.orgId, domain: `off-${run}.test` });
    vi.stubEnv('INBOUND_EMAIL_DOMAIN', '');
    const status = await json<Status>(other.call('GET', '/api/inbound-email/status'));
    expect(status.sharedDomain).toBeNull();
    expect(status.domains).toEqual([expect.objectContaining({ mode: 'off', replyDomain: null, lastReplyAt: null })]);
    vi.stubEnv('INBOUND_EMAIL_DOMAIN', 'replies.shared.test');
  });

  it('shows the last reply once for the shared domain, not for every sending domain on it', async () => {
    const status = await json<Status>(other.call('GET', '/api/inbound-email/status'));
    expect(status.sharedLastReplyAt).toBeNull();
    expect(status.domains.every((d) => d['lastReplyAt'] === null)).toBe(true);
  });

  it('lists sending domains in a stable order, by creation time and then by name', async () => {
    const createdAt = new Date('2026-01-01T00:00:00Z');
    await db.insert(orgEmailDomains).values([
      { orgId: other.orgId, domain: `zz-${run}.test`, createdAt },
      { orgId: other.orgId, domain: `aa-${run}.test`, createdAt },
    ]);
    const status = await json<Status>(other.call('GET', '/api/inbound-email/status'));
    const names = status.domains.map((d) => String(d['domain']));
    expect(names.slice(0, 2)).toEqual([`aa-${run}.test`, `zz-${run}.test`]);
  });

  it('leaves changing the domain to Org Owners and Org Admins, while a Space Admin may look', async () => {
    expect((await spaceAdmin.call('GET', '/api/inbound-email/status')).status).toBe(200);
    expect((await spaceAdmin.call('POST', `/api/inbound-email/domains/${domainId}/reply-domain`)).status).toBe(403);
    expect((await spaceAdmin.call('POST', `/api/inbound-email/domains/${domainId}/verify`)).status).toBe(403);
  });

  it('answers in plain words when the provider cannot receive, or fails', async () => {
    const [noInbound] = await db
      .insert(orgEmailDomains)
      .values({ orgId: org.orgId, domain: `smtp-${run}.test`, provider: 'smtp' })
      .returning();
    const refused = await org.call('POST', `/api/inbound-email/domains/${noInbound!.id}/reply-domain`);
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { error: string }).error).toMatch(/cannot receive replies on your own domain/);

    const [fails] = await db
      .insert(orgEmailDomains)
      .values({ orgId: org.orgId, domain: `down-${run}.test`, provider: 'fake' })
      .returning();
    const fake = getEmailProvider('fake').domains!;
    const spy = vi.spyOn(fake, 'register').mockRejectedValueOnce(new Error('The provider is down'));
    const down = await org.call('POST', `/api/inbound-email/domains/${fails!.id}/reply-domain`);
    spy.mockRestore();
    expect(down.status).toBe(502);
    expect(((await down.json()) as { error: string }).error).toBe('The provider is down');
    const row = await db.query.orgEmailDomains.findFirst({ where: eq(orgEmailDomains.id, fails!.id) });
    expect(row?.replyProviderDomainId).toBeNull();
  });

  it('removes the provider domain again when another request set the domain up first', async () => {
    const [row] = await db
      .insert(orgEmailDomains)
      .values({ orgId: org.orgId, domain: `race-${run}.test`, provider: 'fake' })
      .returning();
    const fake = getEmailProvider('fake').domains!;
    const register = fake.register.bind(fake);
    const registered = vi.spyOn(fake, 'register').mockImplementationOnce(async (name, options) => {
      await db
        .update(orgEmailDomains)
        .set({ replySubdomain: name, replyProviderDomainId: 'fake-won', receivingProvider: 'fake' })
        .where(eq(orgEmailDomains.id, row!.id));
      return register(name, options);
    });
    const removed = vi.spyOn(fake, 'remove');
    const answer = await org.call('POST', `/api/inbound-email/domains/${row!.id}/reply-domain`);
    registered.mockRestore();
    expect(removed).toHaveBeenCalledTimes(1);
    removed.mockRestore();
    const kept = await db.query.orgEmailDomains.findFirst({ where: eq(orgEmailDomains.id, row!.id) });
    expect(kept?.replyProviderDomainId).toBe('fake-won');
    expect(answer.status).not.toBe(201);
  });

  it('removes the reply subdomain at the provider when the sending domain is deleted', async () => {
    const fake = getEmailProvider('fake').domains!;
    const removed = vi.spyOn(fake, 'remove');
    expect((await org.call('DELETE', `/api/email-domains/${domainId}`)).status).toBe(200);
    expect(removed).toHaveBeenCalledWith(expect.stringMatching(/^fake-dom-/));
    removed.mockRestore();
  });

  it('counts replies as on only when the provider reports every record, the receiving one included', () => {
    const rec = (type: string, status: string) => ({ record: 'x', name: 'n', type, value: 'v', ttl: 'Auto', status });
    expect(isVerified({ status: 'verified', records: [rec('TXT', 'verified'), rec('MX', 'verified')] })).toBe(true);
    expect(isVerified({ status: 'verified', records: [rec('TXT', 'verified'), rec('MX', 'pending')] })).toBe(false);
    expect(isVerified({ status: 'verified', records: [rec('TXT', 'verified')] })).toBe(false);
    expect(isVerified({ status: 'pending', records: [rec('MX', 'verified')] })).toBe(false);
  });
});

describe('a received reply in a conversation', () => {
  it('shows the earlier messages and the files, with no stored key', async () => {
    const res = await json<{ emailReply: Record<string, unknown> }>(
      org.call('GET', `/api/conversations/${conversationId}`),
    );
    expect(res.emailReply).toMatchObject({
      subject: 'Re: Hello',
      earlierMessages: expect.stringContaining('please confirm'),
      fromOtherAddress: true,
    });
    const states = Object.fromEntries(
      (res.emailReply['attachments'] as { filename: string; state: string }[]).map((a) => [a.filename, a.state]),
    );
    expect(states).toEqual({ 'proof "1".html': 'ready', 'bad.pdf': 'virus', 'lost.pdf': 'not_kept' });
    expect(JSON.stringify(res)).not.toContain('r2Key');
  });

  it('downloads a clean file as a plain attachment that cannot be opened as a page', async () => {
    getObjectBytes.mockResolvedValue(Buffer.from('<h1/>'));
    const res = await org.call('GET', `/api/conversations/${conversationId}/attachments/${cleanId}`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/octet-stream');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="proof _1_.html"');
    expect(await res.text()).toBe('<h1/>');
  });

  it.each([
    ['an infected file', () => virusId],
    ['a file that was not kept', () => keylessId],
    ['a file that does not exist', () => '00000000-0000-4000-8000-000000000000'],
  ])('answers 404 for %s', async (_name, id) => {
    expect((await org.call('GET', `/api/conversations/${conversationId}/attachments/${id()}`)).status).toBe(404);
  });

  it('answers 404 to another organisation, for the conversation and for its file', async () => {
    expect((await other.call('GET', `/api/conversations/${conversationId}`)).status).toBe(404);
    expect((await other.call('GET', `/api/conversations/${conversationId}/attachments/${cleanId}`)).status).toBe(404);
  });
});

describe('the staff list of refused replies', () => {
  const ids: string[] = [];
  const staff = (path: string, token = adminSessionToken('admin')) =>
    app.fetch(new Request(`http://localhost${path}`, { headers: { Authorization: `Bearer ${token}` } }));

  beforeAll(async () => {
    for (let i = 0; i < 3; i++) {
      const [row] = await db
        .insert(inboundEmailRejections)
        .values({
          provider: 'fake',
          providerMessageId: `rej-${run}-${i}`,
          reason: 'unknown_address',
          receivedAt: new Date(Date.now() + i * 1000 + 1_000_000_000),
        })
        .returning();
      ids.push(row!.id);
    }
  });
  afterAll(async () => {
    for (const id of ids) await db.delete(inboundEmailRejections).where(eq(inboundEmailRejections.id, id));
  });

  it('lists newest first, a page at a time, with no body or sender', async () => {
    const first = await json<{ items: Record<string, unknown>[]; nextCursor: string | null }>(
      staff('/admin/inbound-rejections?limit=2'),
    );
    expect(first.items.map((i) => i['providerMessageId'])).toEqual([`rej-${run}-2`, `rej-${run}-1`]);
    expect(first.nextCursor).not.toBeNull();
    expect(Object.keys(first.items[0]!).sort()).toEqual([
      'id',
      'provider',
      'providerMessageId',
      'reason',
      'receivedAt',
    ]);
    const next = await json<{ items: Record<string, unknown>[] }>(
      staff(`/admin/inbound-rejections?limit=2&cursor=${first.nextCursor}`),
    );
    expect(next.items[0]!['providerMessageId']).toBe(`rej-${run}-0`);
  });

  it('refuses a cursor it cannot read and a caller who is not staff', async () => {
    expect((await staff('/admin/inbound-rejections?cursor=nonsense')).status).toBe(400);
    expect((await app.fetch(new Request('http://localhost/admin/inbound-rejections'))).status).toBe(401);
  });
});
