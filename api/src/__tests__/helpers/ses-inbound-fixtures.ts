import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { bareAddress, type InboundMessage } from '../../services/email-providers/provider.js';
import type { S3Reader } from '../../services/email-providers/ses-client.js';
import { notificationFor } from './sns-signing.js';

export const BUCKET = 'channelops-inbound-test';

const AUTH_PASS =
  'amazonses.com; spf=pass smtp.mailfrom=example.com; dkim=pass header.d=example.com; dmarc=pass header.from=example.com';

/** The message as SES stores it: our message in raw form, with SES's own result line on top. */
export function rawReply(
  message: InboundMessage,
  files: Record<string, Buffer> = {},
  options: { authentication?: string | null; extraHeaders?: Record<string, string> } = {},
): Promise<Buffer> {
  const authentication = options.authentication === undefined ? AUTH_PASS : options.authentication;
  const composer = new MailComposer({
    from: message.from,
    to: message.to,
    subject: message.subject,
    ...(message.messageId && { messageId: message.messageId }),
    ...(message.text && { text: message.text }),
    headers: {
      ...(authentication && { 'Authentication-Results': authentication }),
      ...(message.inReplyTo && { 'In-Reply-To': message.inReplyTo }),
      ...options.extraHeaders,
    },
    attachments: message.attachments.map((a) => ({
      filename: a.filename,
      contentType: a.contentType,
      content: files[a.id] ?? Buffer.from(''),
    })),
  });
  return new Promise((resolve, reject) => {
    composer.compile().build((err, raw) => (err ? reject(err) : resolve(raw)));
  });
}

/** A stand-in for the bucket: remembers stored messages by SES message id and records what was asked. */
export function fakeBucket() {
  const stored = new Map<string, { bytes: Promise<Buffer>; declaredSize?: number }>();
  const calls: string[] = [];
  const reader = {
    send: async (command: { constructor: { name: string }; input: { Bucket: string; Key: string } }) => {
      const kind = command.constructor.name;
      calls.push(`${kind} ${command.input.Bucket}/${command.input.Key}`);
      const id = command.input.Key.replace(/^inbound\//, '');
      const row = stored.get(id);
      if (!row)
        throw Object.assign(new Error('Not found'), { name: kind === 'HeadObjectCommand' ? 'NotFound' : 'NoSuchKey' });
      const bytes = await row.bytes;
      if (kind === 'HeadObjectCommand') return { ContentLength: row.declaredSize ?? bytes.length };
      return { Body: { transformToByteArray: async () => new Uint8Array(bytes) } };
    },
  } as unknown as S3Reader;
  return {
    reader,
    calls,
    put: (id: string, bytes: Promise<Buffer> | Buffer, declaredSize?: number) => {
      stored.set(id, { bytes: Promise.resolve(bytes), ...(declaredSize !== undefined && { declaredSize }) });
    },
  };
}

type Verdicts = {
  virus?: string;
  dmarc?: string;
  dmarcPolicy?: string;
  action?: string | null;
  bucketName?: string;
  objectKey?: string;
};

/** The SNS message SES sends when it has stored a received message in the bucket. */
export function receivedNotice(message: InboundMessage, verdicts: Verdicts = {}): string {
  const action = verdicts.action === undefined ? 'S3' : verdicts.action;
  return notificationFor({
    notificationType: 'Received',
    mail: {
      messageId: message.providerMessageId,
      timestamp: '2026-12-28T10:00:00.000Z',
      source: bareAddress(message.from),
      destination: message.to,
      commonHeaders: {
        from: [message.from],
        subject: message.subject,
        ...(message.messageId && { messageId: message.messageId }),
      },
    },
    receipt: {
      timestamp: '2026-12-28T10:00:01.000Z',
      recipients: message.to,
      virusVerdict: { status: verdicts.virus ?? 'PASS' },
      dmarcVerdict: { status: verdicts.dmarc ?? 'PASS' },
      ...(verdicts.dmarcPolicy && { dmarcPolicy: verdicts.dmarcPolicy }),
      ...(action && {
        action: {
          type: action,
          bucketName: verdicts.bucketName ?? BUCKET,
          objectKey: verdicts.objectKey ?? `inbound/${message.providerMessageId}`,
        },
      }),
    },
  });
}
