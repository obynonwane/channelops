import { GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { simpleParser, type AddressObject, type ParsedMail } from 'mailparser';
import { z } from 'zod';
import {
  AttachmentTooLargeError,
  bareAddress,
  MAX_ATTACHMENT_BYTES,
  MessageTooLargeError,
  UnreadableMessageError,
  type AuthResult,
  type EmailProvider,
  type InboundMessage,
  type InboundNotice,
} from './provider.js';
import type { S3Reader } from './ses-client.js';
import { readEnvelope, verifySns } from './ses-sns.js';

/** SES allows messages up to 40 MB; we read up to 30 MB. */
const MAX_MESSAGE_BYTES = 30 * 1024 * 1024;

/** The receipt rule stores each message under this prefix, named by its SES message id (deploy/ses). */
export const INBOUND_PREFIX = 'inbound/';

const verdict = z.object({ status: z.string() }).optional();

const received = z.object({
  notificationType: z.literal('Received'),
  mail: z.object({
    messageId: z.string().min(1),
    timestamp: z.string(),
    source: z.string(),
    destination: z.array(z.string()).default([]),
    commonHeaders: z
      .object({
        from: z.array(z.string()).default([]),
        subject: z.string().default(''),
        messageId: z.string().nullable().default(null),
      })
      .default({ from: [], subject: '', messageId: null }),
  }),
  receipt: z.object({
    timestamp: z.string().optional(),
    recipients: z.array(z.string()).optional(),
    virusVerdict: verdict,
    dmarcVerdict: verdict,
    action: z.object({ type: z.string() }).optional(),
  }),
});

type Received = z.infer<typeof received>;

function readReceived(message: string): Received | null {
  try {
    const parsed = received.safeParse(JSON.parse(message));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const failed = (v: z.infer<typeof verdict>): boolean => v?.status === 'FAIL';

function noticeFrom({ mail, receipt }: Received): InboundNotice {
  const headers = mail.commonHeaders;
  const spam = failed(receipt.virusVerdict) || failed(receipt.dmarcVerdict);
  return {
    providerMessageId: mail.messageId,
    from: bareAddress(headers.from[0] ?? mail.source),
    to: (receipt.recipients ?? mail.destination).map(bareAddress),
    subject: headers.subject,
    messageId: headers.messageId,
    receivedAt: receipt.timestamp ?? mail.timestamp,
    ...(spam && { rejectAs: 'spam' as const }),
  };
}

function toNotice(message: string): InboundNotice[] {
  const read = readReceived(message);
  if (!read) return [];
  if (read.receipt.action?.type !== 'S3') {
    console.warn('[ses-inbound] a received message was not stored in the bucket; check the receipt rule');
    return [];
  }
  return [noticeFrom(read)];
}

const addresses = (field: AddressObject | AddressObject[] | undefined): string[] =>
  [field ?? []].flat().flatMap((o) => o.value.flatMap((a) => (a.address ? [bareAddress(a.address)] : [])));

/** SES adds its own `Authentication-Results` line first; a line further down could have been written by the sender. */
function authentication(parsed: ParsedMail): InboundMessage['authentication'] {
  const line = parsed.headerLines.find(
    (h) => h.key === 'authentication-results' && /^authentication-results:\s*amazonses\.com/i.test(h.line),
  )?.line;
  if (!line) return null;
  const result = (name: string): AuthResult => {
    const word = new RegExp(`\\b${name}=(\\w+)`, 'i').exec(line)?.[1]?.toLowerCase();
    return word === 'pass' ? 'pass' : word === 'fail' ? 'fail' : 'none';
  };
  return { spf: result('spf'), dkim: result('dkim'), dmarc: result('dmarc') };
}

function headersOf(parsed: ParsedMail): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const { key, line } of parsed.headerLines) {
    if (!(key in headers))
      headers[key] = line
        .slice(line.indexOf(':') + 1)
        .replace(/\s+/g, ' ')
        .trim();
  }
  return headers;
}

const attachmentId = (index: number): string => `att-${index + 1}`;

function toMessage(providerMessageId: string, parsed: ParsedMail): InboundMessage {
  return {
    providerMessageId,
    messageId: parsed.messageId ?? null,
    inReplyTo: parsed.inReplyTo ?? null,
    from: addresses(parsed.from)[0] ?? '',
    to: addresses(parsed.to),
    subject: parsed.subject ?? '',
    headers: headersOf(parsed),
    text: parsed.text ?? null,
    html: parsed.html || null,
    authentication: authentication(parsed),
    attachments: parsed.attachments.map((a, i) => ({
      id: attachmentId(i),
      filename: a.filename ?? `attachment-${i + 1}`,
      contentType: a.contentType,
      size: a.size,
    })),
  };
}

const notFound = (err: unknown): boolean =>
  err instanceof Error && (err.name === 'NotFound' || err.name === 'NoSuchKey' || err.name === 'NoSuchBucket');

async function readStored(client: S3Reader, where: { Bucket: string; Key: string }): Promise<Buffer> {
  try {
    const head = await client.send(new HeadObjectCommand(where));
    if ((head.ContentLength ?? 0) > MAX_MESSAGE_BYTES) throw new MessageTooLargeError();
    const object = await client.send(new GetObjectCommand(where));
    const bytes = await object.Body?.transformToByteArray();
    if (!bytes) throw new UnreadableMessageError();
    return Buffer.from(bytes);
  } catch (err) {
    if (notFound(err)) throw new UnreadableMessageError('The stored message is gone');
    throw err;
  }
}

function inboundBucket(): string {
  const name = process.env['SES_INBOUND_BUCKET']?.trim();
  if (!name) throw new Error('Received email is not set up. Ask your administrator to check the mail settings.');
  return name;
}

export function sesInbound(deps: {
  fetch: typeof fetch;
  bucket: () => S3Reader;
}): NonNullable<EmailProvider['inbound']> {
  let last: { id: string; parsed: ParsedMail } | null = null;

  async function load(providerMessageId: string): Promise<ParsedMail> {
    if (last?.id === providerMessageId) return last.parsed;
    const Bucket = inboundBucket();
    if (!/^[A-Za-z0-9_-]+$/.test(providerMessageId)) throw new UnreadableMessageError();
    const bytes = await readStored(deps.bucket(), { Bucket, Key: `${INBOUND_PREFIX}${providerMessageId}` });
    const parsed = await simpleParser(bytes, { skipImageLinks: true, skipTextToHtml: true });
    last = { id: providerMessageId, parsed };
    return parsed;
  }

  return {
    async parse({ rawBody }) {
      const message = readEnvelope(rawBody);
      await verifySns(message, deps.fetch);
      return message.Type === 'Notification' ? toNotice(message.Message) : [];
    },

    async fetch(providerMessageId) {
      return toMessage(providerMessageId, await load(providerMessageId));
    },

    async downloadAttachment(providerMessageId, id) {
      const parsed = await load(providerMessageId);
      const file = parsed.attachments.find((_, i) => attachmentId(i) === id);
      if (!file) throw new UnreadableMessageError('The attachment is not in the message');
      if (file.size > MAX_ATTACHMENT_BYTES) throw new AttachmentTooLargeError();
      return file.content;
    },
  };
}
