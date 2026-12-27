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
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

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

beforeAll(async () => {
  vi.stubEnv('ADMIN_JWT_SECRET', ADMIN_TEST_SECRET);
  vi.stubEnv('INBOUND_EMAIL_DOMAIN', 'replies.shared.test');
  org = await signUpTestOrg('in-routes');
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
  await removeTestOrg(org);
  await removeTestOrg(other);
});

const json = async <T>(r: Response | Promise<Response>): Promise<T> => (await r).json() as Promise<T>;

describe('where replies come to', () => {
  type Status = { sharedDomain: string | null; domains: Record<string, unknown>[] };

  it('says replies come to our address until the customer has their own', async () => {
    const status = await json<Status>(org.call('GET', '/api/inbound-email/status'));
    expect(status.sharedDomain).toBe('replies.shared.test');
    expect(status.domains).toEqual([
      expect.objectContaining({
        id: domainId,
        mode: 'shared',
        replyDomain: 'replies.shared.test',
        lastReplyAt: expect.any(String),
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
    vi.stubEnv('INBOUND_EMAIL_DOMAIN', '');
    const status = await json<Status>(other.call('GET', '/api/inbound-email/status'));
    expect(status).toEqual({ sharedDomain: null, domains: [] });
    vi.stubEnv('INBOUND_EMAIL_DOMAIN', 'replies.shared.test');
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
