import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AttachmentTooLargeError,
  InvalidSignatureError,
  MAX_ATTACHMENT_BYTES,
  MessageTooLargeError,
  NotConfiguredError,
  UnreadableMessageError,
  type InboundMessage,
} from '../services/email-providers/provider.js';
import { createSesProvider } from '../services/email-providers/ses.js';
import type { SesClient } from '../services/email-providers/ses-client.js';
import { inboundCase } from './helpers/email-provider-contract.js';
import { BUCKET, fakeBucket, rawReply, receivedNotice } from './helpers/ses-inbound-fixtures.js';
import { CERT_URL, TOPIC, certificateFetch, notificationFor, snsBody } from './helpers/sns-signing.js';

const message: InboundMessage = { ...inboundCase, providerMessageId: 'abc123' };
const noClient = { send: async () => ({}) } as unknown as SesClient;

function make() {
  const bucket = fakeBucket();
  const provider = createSesProvider({ client: noClient, fetch: certificateFetch(), bucket: bucket.reader });
  return { bucket, inbound: provider.inbound! };
}

beforeEach(() => {
  vi.stubEnv('SES_REGION', 'us-east-1');
  vi.stubEnv('SES_SNS_TOPIC_ARNS', TOPIC);
  vi.stubEnv('SES_INBOUND_BUCKET', BUCKET);
});
afterEach(() => vi.unstubAllEnvs());

describe('SES received mail: the notice', () => {
  it('names the message, sender, recipients and subject, and nothing of the body', async () => {
    const { inbound } = make();
    const [notice] = await inbound.parse({ rawBody: receivedNotice(message), headers: {} });
    expect(notice).toEqual({
      providerMessageId: 'abc123',
      from: 'ada@example.com',
      to: ['r+tok123@inbound.acme.example'],
      subject: 'Re: Hello',
      messageId: '<reply-1@partner.example>',
      receivedAt: '2026-12-28T10:00:01.000Z',
    });
  });

  it.each([
    ['a virus', { virus: 'FAIL' }],
    ['a failed sender check', { dmarc: 'FAIL' }],
  ])('is marked as spam for %s so it is not read', async (_name, verdicts) => {
    const { inbound, bucket } = make();
    const [notice] = await inbound.parse({ rawBody: receivedNotice(message, verdicts), headers: {} });
    expect(notice?.rejectAs).toBe('spam');
    expect(bucket.calls).toEqual([]);
  });

  it.each([['quarantine'], ['reject']])(
    'is marked as spam for a failed sender check when the sender policy is %s',
    async (dmarcPolicy) => {
      const { inbound, bucket } = make();
      const [notice] = await inbound.parse({
        rawBody: receivedNotice(message, { dmarc: 'FAIL', dmarcPolicy }),
        headers: {},
      });
      expect(notice?.rejectAs).toBe('spam');
      expect(notice?.senderUnverified).toBeUndefined();
      expect(bucket.calls).toEqual([]);
    },
  );

  it('is kept, and marked as not confirmed, for a failed sender check when the sender policy is none', async () => {
    const { inbound } = make();
    const [notice] = await inbound.parse({
      rawBody: receivedNotice(message, { dmarc: 'FAIL', dmarcPolicy: 'none' }),
      headers: {},
    });
    expect(notice?.rejectAs).toBeUndefined();
    expect(notice?.senderUnverified).toBe(true);
  });

  it('is still marked as spam for a virus when the sender policy is none', async () => {
    const { inbound } = make();
    const [notice] = await inbound.parse({
      rawBody: receivedNotice(message, { virus: 'FAIL', dmarc: 'FAIL', dmarcPolicy: 'none' }),
      headers: {},
    });
    expect(notice?.rejectAs).toBe('spam');
  });

  it.each([
    ['a gray result', { dmarc: 'GRAY' }],
    ['no sender check', { dmarc: 'DISABLED' }],
  ])('is not marked as spam for %s', async (_name, verdicts) => {
    const { inbound } = make();
    const [notice] = await inbound.parse({ rawBody: receivedNotice(message, verdicts), headers: {} });
    expect(notice?.rejectAs).toBeUndefined();
  });

  it.each([
    ['the receipt rule did not store the message in the bucket', { action: 'SNS' }],
    ['it was stored in another bucket', { bucketName: 'someone-elses-bucket' }],
    ['it was stored under another prefix', { objectKey: 'mail/abc123' }],
  ])('is refused loudly, to be sent again, when %s', async (_name, verdicts) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { inbound } = make();
    await expect(inbound.parse({ rawBody: receivedNotice(message, verdicts), headers: {} })).rejects.toThrow(
      NotConfiguredError,
    );
    expect(error).toHaveBeenCalledWith(expect.stringContaining('abc123'));
    error.mockRestore();
  });

  it('is refused loudly, to be sent again, when the bucket is not set', async () => {
    vi.stubEnv('SES_INBOUND_BUCKET', '');
    const { inbound } = make();
    await expect(inbound.parse({ rawBody: receivedNotice(message), headers: {} })).rejects.toThrow(/not set up/);
  });

  it('ignores a subscription confirmation and a bounce notice', async () => {
    const { inbound } = make();
    const confirmation = snsBody('SubscriptionConfirmation', {
      Message: 'confirm',
      SubscribeURL: 'https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription',
      Token: 't',
    });
    expect(await inbound.parse({ rawBody: confirmation, headers: {} })).toEqual([]);
    const bounce = notificationFor({ eventType: 'Bounce', bounce: { bounceType: 'Permanent', bouncedRecipients: [] } });
    expect(await inbound.parse({ rawBody: bounce, headers: {} })).toEqual([]);
  });

  it('refuses a notice whose signature, certificate address or topic is wrong', async () => {
    const { inbound } = make();
    const good = JSON.parse(receivedNotice(message));
    const forged = JSON.stringify({ ...good, Signature: Buffer.from('forged').toString('base64') });
    await expect(inbound.parse({ rawBody: forged, headers: {} })).rejects.toThrow(InvalidSignatureError);
    const elsewhere = JSON.stringify({ ...good, SigningCertURL: CERT_URL.replace('amazonaws.com', 'example.com') });
    await expect(inbound.parse({ rawBody: elsewhere, headers: {} })).rejects.toThrow(InvalidSignatureError);
    const foreign = JSON.stringify({ ...good, TopicArn: 'arn:aws:sns:us-east-1:999999999999:someone-else' });
    await expect(inbound.parse({ rawBody: foreign, headers: {} })).rejects.toThrow(InvalidSignatureError);
  });
});

describe('SES received mail: reading the stored message', () => {
  it('reads the message from the bucket under the receipt rule prefix', async () => {
    const { inbound, bucket } = make();
    bucket.put('abc123', rawReply(message, { 'att-1': Buffer.from('%PDF-') }));
    const full = await inbound.fetch('abc123');
    expect(full).toMatchObject({
      providerMessageId: 'abc123',
      from: 'ada@example.com',
      to: ['r+tok123@inbound.acme.example'],
      subject: 'Re: Hello',
      text: 'Thanks, done.',
      inReplyTo: '<sent-1@acme.example>',
      authentication: { spf: 'pass', dkim: 'pass', dmarc: 'pass' },
    });
    expect(full.headers['in-reply-to']).toBe('<sent-1@acme.example>');
    expect(bucket.calls).toEqual([
      `HeadObjectCommand ${BUCKET}/inbound/abc123`,
      `GetObjectCommand ${BUCKET}/inbound/abc123`,
    ]);
  });

  it('refuses a message over 30 MB before reading it', async () => {
    const { inbound, bucket } = make();
    bucket.put('abc123', rawReply(message), 31 * 1024 * 1024);
    await expect(inbound.fetch('abc123')).rejects.toThrow(MessageTooLargeError);
    expect(bucket.calls.some((c) => c.startsWith('GetObjectCommand'))).toBe(false);
  });

  it('says a message that is no longer in the bucket can never be read', async () => {
    const { inbound } = make();
    await expect(inbound.fetch('gone')).rejects.toThrow(UnreadableMessageError);
  });

  it('says an id that is not a plain message id can never be read, and never asks the bucket', async () => {
    const { inbound, bucket } = make();
    await expect(inbound.fetch('../other/key')).rejects.toThrow(UnreadableMessageError);
    expect(bucket.calls).toEqual([]);
  });

  it('lets a failure of the bucket itself through, so the notice is sent again', async () => {
    const throttled = Object.assign(new Error('Slow down'), { name: 'SlowDown' });
    const provider = createSesProvider({
      client: noClient,
      fetch: certificateFetch(),
      bucket: {
        send: async () => {
          throw throttled;
        },
      } as never,
    });
    const failure = await provider.inbound!.fetch('abc123').catch((e: unknown) => e);
    expect(failure).toBe(throttled);
    expect(failure).not.toBeInstanceOf(UnreadableMessageError);
  });

  it('does not call a wrong bucket name a gone message, so the notice is sent again', async () => {
    const wrong = Object.assign(new Error('No such bucket'), { name: 'NoSuchBucket' });
    const provider = createSesProvider({
      client: noClient,
      fetch: certificateFetch(),
      bucket: {
        send: async () => {
          throw wrong;
        },
      } as never,
    });
    expect(await provider.inbound!.fetch('abc123').catch((e: unknown) => e)).toBe(wrong);
  });

  it('answers in plain words when the bucket is not set', async () => {
    vi.stubEnv('SES_INBOUND_BUCKET', '');
    const { inbound } = make();
    await expect(inbound.fetch('abc123')).rejects.toThrow(/not set up/);
  });

  it('has no sender-check result when SES wrote none, and ignores one written further down by the sender', async () => {
    const { inbound, bucket } = make();
    bucket.put('abc123', rawReply(message, {}, { authentication: null }));
    expect((await inbound.fetch('abc123')).authentication).toBeNull();
    bucket.put(
      'abc123',
      rawReply(
        message,
        {},
        { authentication: null, extraHeaders: { 'Authentication-Results': 'mx.example; dmarc=pass' } },
      ),
    );
    expect((await inbound.fetch('abc123')).authentication).toBeNull();
  });

  it('reports a failed sender check from the stored message', async () => {
    const { inbound, bucket } = make();
    bucket.put('abc123', rawReply(message, {}, { authentication: 'amazonses.com; spf=pass; dkim=pass; dmarc=fail' }));
    expect((await inbound.fetch('abc123')).authentication).toEqual({ spf: 'pass', dkim: 'pass', dmarc: 'fail' });
  });
});

describe('SES received mail: attachments', () => {
  it('lists the files and downloads one without reading the bucket twice for the same message', async () => {
    const { inbound, bucket } = make();
    bucket.put('abc123', rawReply(message, { 'att-1': Buffer.from('%PDF-') }));
    const full = await inbound.fetch('abc123');
    expect(full.attachments).toEqual([{ id: 'att-1', filename: 'proof.pdf', contentType: 'application/pdf', size: 5 }]);
    expect((await inbound.downloadAttachment('abc123', 'att-1')).toString()).toBe('%PDF-');
    expect(bucket.calls.filter((c) => c.startsWith('GetObjectCommand'))).toHaveLength(1);
  });

  it('keeps each of two interleaved messages for its own attachments', async () => {
    const { inbound, bucket } = make();
    const other = { ...message, providerMessageId: 'def456' };
    bucket.put('abc123', rawReply(message, { 'att-1': Buffer.from('A') }));
    bucket.put('def456', rawReply(other, { 'att-1': Buffer.from('B') }));
    await inbound.fetch('abc123');
    await inbound.fetch('def456');
    expect((await inbound.downloadAttachment('abc123', 'att-1')).toString()).toBe('A');
    expect((await inbound.downloadAttachment('def456', 'att-1')).toString()).toBe('B');
    expect(bucket.calls.filter((c) => c.startsWith('GetObjectCommand'))).toHaveLength(2);
  });

  it('refuses a file over the 10 MB limit', async () => {
    const { inbound, bucket } = make();
    bucket.put('abc123', rawReply(message, { 'att-1': Buffer.alloc(MAX_ATTACHMENT_BYTES + 1, 1) }));
    await expect(inbound.downloadAttachment('abc123', 'att-1')).rejects.toThrow(AttachmentTooLargeError);
  });

  it('says a file that is not in the message can never be read', async () => {
    const { inbound, bucket } = make();
    bucket.put('abc123', rawReply(message, { 'att-1': Buffer.from('x') }));
    await expect(inbound.downloadAttachment('abc123', 'att-9')).rejects.toThrow(UnreadableMessageError);
  });
});

describe('SES reply domains', () => {
  const missing = Object.assign(new Error('not found'), { name: 'NotFoundException' });
  const sent: string[] = [];
  const client = {
    send: async (command: { constructor: { name: string } }) => {
      sent.push(command.constructor.name);
      if (
        command.constructor.name === 'GetEmailIdentityCommand' ||
        command.constructor.name === 'DeleteEmailIdentityCommand'
      )
        throw missing;
      return {};
    },
  } as unknown as SesClient;
  const withMx = (exchanges: string[] | Error) =>
    createSesProvider({
      client,
      fetch: certificateFetch(),
      resolveMx: async () => {
        if (exchanges instanceof Error) throw exchanges;
        return exchanges.map((exchange) => ({ exchange, priority: 10 }));
      },
    }).domains!;

  it('gives the one record that sends mail to SES, and makes no identity for it', async () => {
    sent.length = 0;
    const domain = await withMx([]).register('replies.acme.example', { receiving: true, tenant: 'org-1' });
    expect(domain).toMatchObject({
      providerDomainId: 'receiving:replies.acme.example',
      status: 'pending',
      records: [
        {
          type: 'MX',
          name: 'replies.acme.example',
          value: 'inbound-smtp.us-east-1.amazonaws.com',
          priority: 10,
          status: 'pending',
        },
      ],
    });
    expect(sent).toEqual([]);
  });

  it('is verified once the MX record points at SES, with or without a trailing dot', async () => {
    for (const exchange of ['inbound-smtp.us-east-1.amazonaws.com', 'Inbound-SMTP.us-east-1.amazonaws.com.']) {
      const domain = await withMx([exchange]).read('receiving:replies.acme.example');
      expect(domain.status).toBe('verified');
    }
  });

  it('stays pending when the MX record points elsewhere or cannot be looked up', async () => {
    expect((await withMx(['mx.other.example']).read('receiving:replies.acme.example')).status).toBe('pending');
    expect((await withMx(new Error('ENOTFOUND')).read('receiving:replies.acme.example')).status).toBe('pending');
  });

  it('removes a reply domain without asking SES, which holds nothing for it', async () => {
    sent.length = 0;
    await expect(withMx([]).remove('receiving:replies.acme.example')).resolves.toBeUndefined();
    expect(sent).toEqual([]);
  });

  it('still reports a missing sending identity as an error, never as a reply domain', async () => {
    await expect(withMx(['inbound-smtp.us-east-1.amazonaws.com']).read('news.acme.example')).rejects.toThrow(
      'not found',
    );
  });
});
