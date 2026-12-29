import { and, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../app.js';
import { getDb } from '../database.js';
import {
  channels,
  emailThreads,
  inboundEmailRejections,
  inboundEmails,
  monitoredMessages,
  platformConnections,
} from '../db/index.js';
import { getEmailProvider } from '../services/email-providers/registry.js';
import type { FakeEmailProvider } from '../services/email-providers/fake.js';
import {
  MessageTooLargeError,
  UnreadableMessageError,
  type InboundMessage,
} from '../services/email-providers/provider.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const fake = getEmailProvider('fake') as FakeEmailProvider;
const db = getDb();
const DOMAIN = 'inbound.channelops.test';
const run = Math.random().toString(36).slice(2, 8);

type Seed = { org: TestOrg; channelId: string; threadId: string; token: string; recipient: string };

async function seed(label: string, token: string): Promise<Seed> {
  const org = await signUpTestOrg(label);
  const recipient = `ada-${label}-${run}@example.com`;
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
      externalId: recipient,
      name: 'Ada',
      monitor: true,
    })
    .returning();
  const [thread] = await db
    .insert(emailThreads)
    .values({
      orgId: org.orgId,
      spaceId: org.spaceId,
      token,
      recipientAddress: recipient,
      replyDomain: DOMAIN,
      channelId: channel!.id,
    })
    .returning();
  return { org, channelId: channel!.id, threadId: thread!.id, token, recipient };
}

let a: Seed;
let b: Seed;
let counter = 0;
const rejectedIds: string[] = [];

beforeAll(async () => {
  a = await seed('in-a', `aaaaaaaaaaaaaaaaaaaa${run.slice(0, 2)}`.slice(0, 22));
  b = await seed('in-b', `bbbbbbbbbbbbbbbbbbbb${run.slice(0, 2)}`.slice(0, 22));
});

afterAll(async () => {
  for (const s of [a, b]) {
    await db.delete(monitoredMessages).where(eq(monitoredMessages.orgId, s.org.orgId));
    await removeTestOrg(s.org);
  }
  await db.delete(inboundEmailRejections).where(inArray(inboundEmailRejections.providerMessageId, rejectedIds));
});

function message(overrides: Partial<InboundMessage> & { to: string[] }): InboundMessage {
  counter += 1;
  return {
    providerMessageId: `in-${run}-${counter}`,
    messageId: `<m${counter}@partner.example>`,
    inReplyTo: null,
    from: 'ada@example.com',
    subject: 'Re: Hello',
    headers: {},
    text: 'Thanks, done.',
    html: null,
    authentication: { spf: 'pass', dkim: 'pass', dmarc: 'pass' },
    attachments: [],
    ...overrides,
  };
}

async function deliver(m: InboundMessage): Promise<Response> {
  rejectedIds.push(m.providerMessageId);
  const hook = fake.receive(m);
  return app.fetch(
    new Request('http://localhost/webhooks/email/fake', { method: 'POST', headers: hook.headers, body: hook.rawBody }),
  );
}

const addressOf = (s: Seed): string => `r+${s.token}@${DOMAIN}`;
const stored = (id: string) => db.query.inboundEmails.findFirst({ where: eq(inboundEmails.providerMessageId, id) });
const rejected = (id: string) =>
  db.query.inboundEmailRejections.findFirst({ where: eq(inboundEmailRejections.providerMessageId, id) });

describe('a reply to an email we sent', () => {
  it("is stored in the thread's own organisation and shown as a conversation there", async () => {
    const m = message({ to: [addressOf(a)], from: `Ada <${a.recipient}>` });
    expect((await deliver(m)).status).toBe(200);
    const row = await stored(m.providerMessageId);
    expect(row).toMatchObject({
      orgId: a.org.orgId,
      threadId: a.threadId,
      fromMatchesRecipient: true,
      automatic: false,
      status: 'received',
      bodyText: 'Thanks, done.',
    });
    const conversation = await db.query.monitoredMessages.findFirst({
      where: eq(monitoredMessages.id, row!.monitoredMessageId!),
    });
    expect(conversation).toMatchObject({ orgId: a.org.orgId, channelId: a.channelId, body: 'Thanks, done.' });
  });

  it('is never stored in another organisation, whatever else the message names', async () => {
    const m = message({ to: [addressOf(a)] });
    await deliver(m);
    expect(
      await db.query.inboundEmails.findFirst({
        where: and(eq(inboundEmails.providerMessageId, m.providerMessageId), eq(inboundEmails.orgId, b.org.orgId)),
      }),
    ).toBeUndefined();
    expect(await db.query.monitoredMessages.findMany({ where: and(eq(monitoredMessages.orgId, b.org.orgId)) })).toEqual(
      [],
    );
  });

  it('is stored once when the provider delivers it twice', async () => {
    const m = message({ to: [addressOf(b)] });
    await deliver(m);
    await deliver(m);
    const rows = await db.query.inboundEmails.findMany({
      where: eq(inboundEmails.providerMessageId, m.providerMessageId),
    });
    expect(rows).toHaveLength(1);
    expect(await db.query.monitoredMessages.findMany({ where: eq(monitoredMessages.orgId, b.org.orgId) })).toHaveLength(
      1,
    );
  });

  it('is marked when it comes from another address than the one we wrote to', async () => {
    const m = message({ to: [addressOf(a)], from: 'someone.else@example.com' });
    await deliver(m);
    expect((await stored(m.providerMessageId))?.fromMatchesRecipient).toBe(false);
  });

  it('keeps the quoted history apart from what the partner wrote', async () => {
    const m = message({
      to: [addressOf(a)],
      text: 'Confirmed.\n\nOn Mon, 27 Dec 2026, Acme wrote:\n> Please confirm\n> by Friday',
    });
    await deliver(m);
    const row = await stored(m.providerMessageId);
    expect(row?.bodyText).toBe('Confirmed.');
    expect(row?.quotedText).toContain('Please confirm');
  });

  it('is labelled automatic and handled without a person when it is an out-of-office', async () => {
    const m = message({ to: [addressOf(a)], headers: { 'auto-submitted': 'auto-replied' }, text: 'I am away.' });
    await deliver(m);
    const row = await stored(m.providerMessageId);
    expect(row?.automatic).toBe(true);
    const conversation = await db.query.monitoredMessages.findFirst({
      where: eq(monitoredMessages.id, row!.monitoredMessageId!),
    });
    expect(conversation?.status).toBe('ignored');
  });
});

describe('a reply that is not shown as a conversation, or is shown twice', () => {
  it('is kept as an inbound email only, with no conversation, when the channel is not set to see partner replies', async () => {
    const c = await seed('in-c', 'cccccccccccccccccccccc');
    await db.update(channels).set({ monitor: false }).where(eq(channels.id, c.channelId));
    const m = message({ to: [addressOf(c)] });
    await deliver(m);
    const row = await stored(m.providerMessageId);
    expect(row).toMatchObject({ status: 'received', monitoredMessageId: null });
    expect(await db.query.monitoredMessages.findMany({ where: eq(monitoredMessages.orgId, c.org.orgId) })).toEqual([]);
    await removeTestOrg(c.org);
  });

  it('finds the conversation an earlier half-finished attempt made, instead of losing it', async () => {
    const m = message({ to: [addressOf(a)], text: 'Retry me.' });
    const [claimedConversation] = await db
      .insert(monitoredMessages)
      .values({ orgId: a.org.orgId, channelId: a.channelId, externalMsgId: m.providerMessageId, body: 'Retry me.' })
      .returning();
    await db.insert(inboundEmails).values({
      orgId: a.org.orgId,
      threadId: a.threadId,
      provider: 'fake',
      providerMessageId: m.providerMessageId,
      fromAddress: a.recipient,
      fromMatchesRecipient: true,
      automatic: false,
      status: 'failed',
    });
    await deliver(m);
    const row = await stored(m.providerMessageId);
    expect(row).toMatchObject({ status: 'received', monitoredMessageId: claimedConversation!.id });
  });

  it('is still attributed when the same reply address is listed twice', async () => {
    const m = message({ to: [addressOf(a), addressOf(a).toUpperCase().replace('R+', 'r+')] });
    await deliver(m);
    expect((await stored(m.providerMessageId))?.threadId).toBe(a.threadId);
  });
});

describe('mail that is not a reply to one of our emails', () => {
  it('creates nothing in any organisation for an unknown token, and keeps a rejection with no body', async () => {
    const m = message({ to: [`r+zzzzzzzzzzzzzzzzzzzzzz@${DOMAIN}`] });
    expect((await deliver(m)).status).toBe(200);
    expect(await stored(m.providerMessageId)).toBeUndefined();
    expect(await rejected(m.providerMessageId)).toMatchObject({ reason: 'unknown_address', provider: 'fake' });
  });

  it('is refused when a real token arrives on a different domain', async () => {
    const m = message({ to: [`r+${a.token}@other.example`] });
    await deliver(m);
    expect(await stored(m.providerMessageId)).toBeUndefined();
    expect((await rejected(m.providerMessageId))?.reason).toBe('unknown_address');
  });

  it('is refused when it names the threads of two organisations at once', async () => {
    const m = message({ to: [addressOf(a), addressOf(b)] });
    await deliver(m);
    expect(await stored(m.providerMessageId)).toBeUndefined();
    expect((await rejected(m.providerMessageId))?.reason).toBe('unknown_address');
  });

  it('is rejected as spam when the sender fails DMARC', async () => {
    const m = message({ to: [addressOf(a)], authentication: { spf: 'fail', dkim: 'fail', dmarc: 'fail' } });
    await deliver(m);
    expect(await stored(m.providerMessageId)).toBeUndefined();
    expect((await rejected(m.providerMessageId))?.reason).toBe('spam');
  });

  it('is kept and marked as not confirmed when the provider says the sender check failed but its policy takes no action', async () => {
    const m = message({ to: [addressOf(a)], authentication: { spf: 'fail', dkim: 'fail', dmarc: 'fail' } });
    rejectedIds.push(m.providerMessageId);
    const hook = fake.receive(m);
    const flagged = JSON.stringify({ inbound: [{ ...JSON.parse(hook.rawBody).inbound[0], senderUnverified: true }] });
    const res = await app.fetch(
      new Request('http://localhost/webhooks/email/fake', { method: 'POST', headers: hook.headers, body: flagged }),
    );
    expect(res.status).toBe(200);
    expect((await stored(m.providerMessageId))?.senderUnverified).toBe(true);
    expect(await rejected(m.providerMessageId)).toBeUndefined();
  });

  it('is rejected as spam without being read when the provider already judged it so', async () => {
    const m = message({ to: [addressOf(a)] });
    rejectedIds.push(m.providerMessageId);
    const hook = fake.receive(m);
    const flagged = JSON.stringify({ inbound: [{ ...JSON.parse(hook.rawBody).inbound[0], rejectAs: 'spam' }] });
    const read = vi.spyOn(fake.inbound, 'fetch');
    const res = await app.fetch(
      new Request('http://localhost/webhooks/email/fake', { method: 'POST', headers: hook.headers, body: flagged }),
    );
    expect(res.status).toBe(200);
    expect(read).not.toHaveBeenCalled();
    expect(await stored(m.providerMessageId)).toBeUndefined();
    expect((await rejected(m.providerMessageId))?.reason).toBe('spam');
    read.mockRestore();
  });

  it.each([
    ['is too large to read', new MessageTooLargeError(), 'too_large'],
    ['can never be read', new UnreadableMessageError(), 'unreadable'],
  ])('is recorded as a rejection and answered 200 when the message %s', async (_name, failure, reason) => {
    const m = message({ to: [addressOf(a)] });
    const read = vi.spyOn(fake.inbound, 'fetch').mockRejectedValueOnce(failure);
    const res = await deliver(m);
    expect(res.status).toBe(200);
    expect(await stored(m.providerMessageId)).toBeUndefined();
    expect((await rejected(m.providerMessageId))?.reason).toBe(reason);
    read.mockRestore();
  });

  it('is answered 502 and recorded nowhere when the message cannot be read yet, so the provider tries again', async () => {
    const m = message({ to: [addressOf(a)] });
    const read = vi.spyOn(fake.inbound, 'fetch').mockRejectedValueOnce(new Error('S3 is slow'));
    const res = await deliver(m);
    expect(res.status).toBe(502);
    expect(await rejected(m.providerMessageId)).toBeUndefined();
    read.mockRestore();
  });

  it('is refused with 401 and stores nothing when the signature does not match', async () => {
    const m = message({ to: [addressOf(a)] });
    const hook = fake.receive(m);
    const res = await app.fetch(
      new Request('http://localhost/webhooks/email/fake', {
        method: 'POST',
        headers: { 'x-fake-signature': 'wrong' },
        body: hook.rawBody,
      }),
    );
    expect(res.status).toBe(401);
    expect(await stored(m.providerMessageId)).toBeUndefined();
    expect(await rejected(m.providerMessageId)).toBeUndefined();
  });

  it('answers 502 so the provider tries again when the message cannot be fetched yet', async () => {
    const body = JSON.stringify({
      inbound: [
        {
          providerMessageId: 'never-received',
          from: 'a@b.c',
          to: [addressOf(a)],
          subject: 's',
          messageId: null,
          receivedAt: new Date().toISOString(),
        },
      ],
    });
    const res = await app.fetch(
      new Request('http://localhost/webhooks/email/fake', {
        method: 'POST',
        headers: { 'x-fake-signature': 'ok' },
        body,
      }),
    );
    expect(res.status).toBe(502);
    expect(await stored('never-received')).toBeUndefined();
  });
});
