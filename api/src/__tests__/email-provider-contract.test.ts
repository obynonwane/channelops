import { createHmac } from 'node:crypto';
import { beforeEach, afterEach, vi } from 'vitest';
import { runEmailProviderContract, type EmailProviderHarness } from './helpers/email-provider-contract.js';
import { FakeEmailProvider } from '../services/email-providers/fake.js';
import { createResendProvider } from '../services/email-providers/resend.js';
import { createSesProvider } from '../services/email-providers/ses.js';
import type { SesClient } from '../services/email-providers/ses-client.js';
import { TOPIC, certificateFetch, notificationFor } from './helpers/sns-signing.js';
import { BUCKET, fakeBucket, rawReply, receivedNotice } from './helpers/ses-inbound-fixtures.js';
import type { EmailEvent, InboundMessage } from '../services/email-providers/provider.js';

runEmailProviderContract('fake', (): EmailProviderHarness => {
  const provider = new FakeEmailProvider();
  return {
    provider,
    signed: (events) => provider.signed(events),
    unsigned: (events) => ({ ...provider.signed(events), headers: { 'x-fake-signature': 'wrong' } }),
    receive: (message, files) => provider.receive(message, files),
    receiveUnsigned: (message) => ({ ...provider.receive(message), headers: { 'x-fake-signature': 'wrong' } }),
  };
});

const SECRET = 'whsec-contract-test';

function resendBody(events: EmailEvent[]): string {
  const e = events[0]!;
  return JSON.stringify({
    type: e.type === 'bounced' ? 'email.bounced' : 'email.complained',
    data: {
      to: [e.address],
      ...(e.type === 'bounced' && {
        bounce: { type: e.hard ? 'Permanent' : 'Transient', ...(e.code && { code: e.code }) },
      }),
    },
  });
}

function svixHeaders(rawBody: string, id: string, secret: string): Record<string, string> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', secret).update(`${id}.${timestamp}.${rawBody}`).digest('base64');
  return { 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}` };
}

function resendReceivedBody(message: InboundMessage): string {
  return JSON.stringify({
    type: 'email.received',
    created_at: '2026-12-27T10:00:00.000Z',
    data: {
      email_id: message.providerMessageId,
      created_at: '2026-12-27T10:00:00.000Z',
      from: message.from,
      to: message.to,
      message_id: message.messageId,
      subject: message.subject,
      attachments: message.attachments.map((a) => ({ id: a.id, filename: a.filename, content_type: a.contentType })),
    },
  });
}

/** What the Resend API answers when asked for a received message and its attachments. */
const receivedAtResend = new Map<string, { message: InboundMessage; files: Record<string, Buffer> }>();

function resendReceivingAnswer(path: string): { status: number; body?: unknown; bytes?: Buffer } | null {
  const file = /^\/emails\/receiving\/([^/]+)\/attachments\/([^/]+)$/.exec(path);
  if (file) {
    return { status: 200, body: { id: file[2], download_url: `https://cdn.resend.app/${file[1]}/${file[2]}` } };
  }
  const mail = /^\/emails\/receiving\/([^/]+)$/.exec(path);
  if (!mail) return null;
  const held = receivedAtResend.get(mail[1]!);
  if (!held) return { status: 404, body: { message: 'not found' } };
  const m = held.message;
  return {
    status: 200,
    body: {
      id: m.providerMessageId,
      to: m.to,
      from: m.from,
      subject: m.subject,
      text: m.text,
      html: m.html,
      message_id: m.messageId,
      headers: { 'In-Reply-To': m.inReplyTo },
      authentication: m.authentication,
      attachments: m.attachments.map((a) => ({
        id: a.id,
        filename: a.filename,
        content_type: a.contentType,
        size: a.size,
      })),
    },
  };
}

function resendOutsideAnswer(url: string) {
  if (url.startsWith('https://cdn.resend.app/')) {
    const [, , , mailId, attId] = url.split('/');
    const bytes = receivedAtResend.get(mailId!)?.files[attId!] ?? Buffer.alloc(0);
    const arrayBuffer = async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return { ok: true, status: 200, arrayBuffer };
  }
  const received = resendReceivingAnswer(url.replace('https://api.resend.com', ''));
  if (!received) return null;
  return {
    ok: received.status < 400,
    status: received.status,
    json: async () => received.body,
    text: async () => JSON.stringify(received.body),
  };
}

/** A stand-in for the Resend API: remembers domains and answers like it. */
function fakeResendFetch() {
  const domains = new Map<string, { id: string; name: string; status: string; records: unknown[] }>();
  return vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
    const outside = resendOutsideAnswer(url);
    if (outside) return outside;
    const path = url.replace('https://api.resend.com', '');
    const json = (body: unknown) => ({
      ok: true,
      status: 200,
      json: async () => body,
      text: async () => JSON.stringify(body),
    });
    if (path === '/emails') return json({ id: 'resend-msg-1' });
    if (path === '/domains' && init?.method === 'POST') {
      const name = (JSON.parse(init.body ?? '{}') as { name: string }).name;
      const row = {
        id: 'dom_1',
        name,
        status: 'not_started',
        records: [
          {
            record: 'DKIM',
            name: 'resend._domainkey',
            type: 'TXT',
            value: 'p=abc',
            ttl: 'Auto',
            status: 'not_started',
          },
        ],
      };
      domains.set(row.id, row);
      return json(row);
    }
    const id = path.split('/')[2]!;
    if (path.endsWith('/verify')) return json({ id });
    if (init?.method === 'DELETE') return json({ id, deleted: true });
    return json(domains.get(id));
  });
}

runEmailProviderContract('resend', (): EmailProviderHarness => {
  const provider = createResendProvider({ fetch: fakeResendFetch() as unknown as typeof fetch });
  return {
    provider,
    signed: (events) => {
      const rawBody = resendBody(events);
      return { rawBody, headers: svixHeaders(rawBody, events[0]!.eventId, SECRET) };
    },
    unsigned: (events) => {
      const rawBody = resendBody(events);
      return { rawBody, headers: svixHeaders(rawBody, events[0]!.eventId, 'another-secret') };
    },
    receive: (message, files = {}) => {
      receivedAtResend.set(message.providerMessageId, { message, files });
      const rawBody = resendReceivedBody(message);
      return { rawBody, headers: svixHeaders(rawBody, `msg_${message.providerMessageId}`, SECRET) };
    },
    receiveUnsigned: (message) => {
      const rawBody = resendReceivedBody(message);
      return { rawBody, headers: svixHeaders(rawBody, `msg_${message.providerMessageId}`, 'another-secret') };
    },
  };
});

beforeEach(() => {
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('RESEND_WEBHOOK_SECRET', SECRET);
});
afterEach(() => vi.unstubAllEnvs());

/** What SES answers to the calls a send and a domain make; nothing else is asked in the contract. */
function sesAnswers(): SesClient {
  return {
    send: async (command: { constructor: { name: string } }) => {
      const name = command.constructor.name;
      if (name === 'SendEmailCommand') return { MessageId: 'ses-msg-1' };
      if (name === 'GetEmailIdentityCommand') {
        return {
          VerifiedForSendingStatus: false,
          DkimAttributes: { Status: 'PENDING', Tokens: ['aaa', 'bbb', 'ccc'] },
          MailFromAttributes: { MailFromDomain: 'bounce.news.acme.example', MailFromDomainStatus: 'PENDING' },
        };
      }
      return {};
    },
  } as unknown as SesClient;
}

function sesNotice(events: EmailEvent[]): string {
  const e = events[0]!;
  return notificationFor(
    e.type === 'bounced'
      ? {
          eventType: 'Bounce',
          bounce: {
            bounceType: e.hard ? 'Permanent' : 'Transient',
            feedbackId: e.eventId,
            bouncedRecipients: [{ emailAddress: e.address, ...(e.code && { status: e.code }) }],
          },
        }
      : {
          eventType: 'Complaint',
          complaint: { feedbackId: e.eventId, complainedRecipients: [{ emailAddress: e.address }] },
        },
  );
}

runEmailProviderContract('ses', (): EmailProviderHarness => {
  vi.stubEnv('SES_SNS_TOPIC_ARNS', TOPIC);
  vi.stubEnv('SES_REGION', 'us-east-1');
  vi.stubEnv('SES_INBOUND_BUCKET', BUCKET);
  const bucket = fakeBucket();
  return {
    provider: createSesProvider({ client: sesAnswers(), fetch: certificateFetch(), bucket: bucket.reader }),
    receive: (message, files) => {
      bucket.put(message.providerMessageId, rawReply(message, files));
      return { rawBody: receivedNotice(message), headers: {} };
    },
    receiveUnsigned: (message) => ({
      rawBody: JSON.stringify({
        ...JSON.parse(receivedNotice(message)),
        Signature: Buffer.from('not the signature').toString('base64'),
      }),
      headers: {},
    }),
    signed: (events) => ({ rawBody: sesNotice(events), headers: {} }),
    unsigned: (events) => ({
      rawBody: JSON.stringify({
        ...JSON.parse(sesNotice(events)),
        Signature: Buffer.from('not the signature').toString('base64'),
      }),
      headers: {},
    }),
  };
});
