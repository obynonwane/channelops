import { createHmac, timingSafeEqual } from 'node:crypto';
import dns from 'node:dns/promises';
import {
  attachmentsFor,
  bareAddress,
  AttachmentTooLargeError,
  InvalidPayloadError,
  MAX_ATTACHMENT_BYTES,
  InvalidSignatureError,
  NotConfiguredError,
  type DnsRecord,
  type EmailEvent,
  type AuthResult,
  domainOf,
  type EmailProvider,
  type InboundMessage,
  type InboundNotice,
  type OutgoingEmail,
  type ProviderDomain,
} from './provider.js';

type ResendDomain = { id: string; name: string; status: string; records: DnsRecord[] };

const BASE = 'https://api.resend.com';

function fromHeader(message: OutgoingEmail): string {
  return message.fromName ? `${message.fromName} <${message.from}>` : message.from;
}

async function failure(res: { status: number; text(): Promise<string> }): Promise<Error> {
  const text = await res.text();
  if (res.status === 401) {
    return new Error('Resend API key is not configured or is invalid. Add RESEND_API_KEY to your environment.');
  }
  try {
    return new Error((JSON.parse(text) as { message?: string }).message ?? text);
  } catch {
    return new Error(text);
  }
}

async function lookup<T>(find: () => Promise<T>, passes: (found: T) => boolean): Promise<boolean> {
  try {
    return passes(await find());
  } catch {
    return false;
  }
}

const dnsGuide: NonNullable<EmailProvider['dnsGuide']> = {
  records: (domain) => [
    {
      type: 'TXT',
      name: '@',
      value: 'v=spf1 include:_spf.resend.com ~all',
      purpose: 'SPF — authorises Resend to send on your behalf',
    },
    {
      type: 'TXT',
      name: 'resend._domainkey',
      value: 'p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQ...',
      purpose: 'DKIM — cryptographic signature for deliverability',
    },
    {
      type: 'TXT',
      name: '_dmarc',
      value: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}`,
      purpose: 'DMARC — policy for failed SPF/DKIM',
    },
    { type: 'MX', name: '@', value: 'feedback-smtp.resend.com', purpose: 'MX — bounce and complaint feedback loop' },
  ],
  async check(domain) {
    const spf = await lookup(
      () => dns.resolveTxt(domain),
      (txt) => txt.some((r) => r.join('').includes('include:_spf.resend.com')),
    );
    const dkim = await lookup(
      () => dns.resolveTxt(`resend._domainkey.${domain}`),
      () => true,
    );
    const dmarc = await lookup(
      () => dns.resolveTxt(`_dmarc.${domain}`),
      (txt) => txt.some((r) => r.join('').includes('v=DMARC1')),
    );
    const mx = await lookup(
      () => dns.resolveMx(domain),
      (found) => found.some((r) => r.exchange.includes('resend.com')),
    );
    return [
      { type: 'TXT', name: '@', verified: spf },
      { type: 'TXT', name: 'resend._domainkey', verified: dkim },
      { type: 'TXT', name: '_dmarc', verified: dmarc },
      { type: 'MX', name: '@', verified: mx },
    ];
  },
};

function toDomain(row: ResendDomain): ProviderDomain {
  return { providerDomainId: row.id, status: row.status, records: row.records ?? [] };
}

const DOWNLOAD_TIMEOUT_MS = 30_000;
const TOLERANCE_SECONDS = 5 * 60;

/** A secret shown as `whsec_<base64>` signs with the decoded bytes; any other value is used as it is. */
function signingKey(secret: string): string | Buffer {
  return secret.startsWith('whsec_') ? Buffer.from(secret.slice('whsec_'.length), 'base64') : secret;
}

function validSignature(headers: Record<string, string>, rawBody: string, secret: string): boolean {
  const id = headers['svix-id'] ?? '';
  const timestamp = headers['svix-timestamp'] ?? '';
  const signature = headers['svix-signature'] ?? '';
  if (!id || !timestamp || !signature) return false;
  const sent = Number(timestamp);
  if (!Number.isFinite(sent) || Math.abs(Date.now() / 1000 - sent) > TOLERANCE_SECONDS) return false;
  const expected = `v1,${createHmac('sha256', signingKey(secret)).update(`${id}.${timestamp}.${rawBody}`).digest('base64')}`;
  return signature.split(' ').some((sig) => {
    try {
      return timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    } catch {
      return false;
    }
  });
}

function readSignedPayload(headers: Record<string, string>, rawBody: string): Record<string, unknown> {
  const secret = process.env['RESEND_WEBHOOK_SECRET'];
  if (!secret) throw new NotConfiguredError('Resend webhook is not configured');
  if (!validSignature(headers, rawBody, secret)) throw new InvalidSignatureError();
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new InvalidPayloadError();
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new InvalidPayloadError();
  return parsed as Record<string, unknown>;
}

const asString = (value: unknown): string => (typeof value === 'string' ? value : '');
const asAddressList = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value])
    .filter((a): a is string => typeof a === 'string' && a !== '')
    .map(bareAddress);

function toNotices(payload: Record<string, unknown>): InboundNotice[] {
  if (payload['type'] !== 'email.received') return [];
  const data = (payload['data'] ?? {}) as Record<string, unknown>;
  const providerMessageId = asString(data['email_id']);
  if (!providerMessageId) return [];
  return [
    {
      providerMessageId,
      from: bareAddress(asString(data['from'])),
      to: asAddressList(data['to']),
      subject: asString(data['subject']),
      messageId: asString(data['message_id']) || null,
      receivedAt: asString(data['created_at']) || new Date().toISOString(),
    },
  ];
}

function authResult(value: unknown): AuthResult {
  return value === 'pass' || value === 'fail' ? value : 'none';
}

function toInboundMessage(providerMessageId: string, data: Record<string, unknown>): InboundMessage {
  const headers = Object.fromEntries(
    Object.entries((data['headers'] ?? {}) as Record<string, unknown>).map(([k, v]) => [k.toLowerCase(), asString(v)]),
  );
  const auth = data['authentication'] as Record<string, unknown> | null | undefined;
  const files = Array.isArray(data['attachments']) ? (data['attachments'] as Record<string, unknown>[]) : [];
  return {
    providerMessageId,
    messageId: asString(data['message_id']) || null,
    inReplyTo: headers['in-reply-to'] || null,
    from: bareAddress(asString(data['from'])),
    to: asAddressList(data['to']),
    subject: asString(data['subject']),
    headers,
    text: typeof data['text'] === 'string' ? data['text'] : null,
    html: typeof data['html'] === 'string' ? data['html'] : null,
    authentication: auth
      ? { spf: authResult(auth['spf']), dkim: authResult(auth['dkim']), dmarc: authResult(auth['dmarc']) }
      : null,
    attachments: files.map((f) => ({
      id: asString(f['id']),
      filename: asString(f['filename']) || 'attachment',
      contentType: asString(f['content_type']) || 'application/octet-stream',
      size: typeof f['size'] === 'number' ? f['size'] : null,
    })),
  };
}

function toEvents(eventId: string, payload: Record<string, unknown>): EmailEvent[] {
  const type = payload['type'];
  const data = (payload['data'] ?? {}) as Record<string, unknown>;
  const to = data['to'];
  const addresses = (Array.isArray(to) ? to : [to]).filter((a): a is string => typeof a === 'string' && a !== '');
  // A complaint names every recipient of the message, not who complained, so it counts only when there was one.
  const domain = domainOf(data['from']);
  const from = domain ? { domain } : {};
  if (type === 'email.complained')
    return addresses.length !== 1
      ? []
      : addresses.map((address) => ({ type: 'complained', eventId: `${eventId}:${address}`, address, ...from }));
  if (type !== 'email.bounced') return [];
  const bounce = data['bounce'] as Record<string, unknown> | undefined;
  const code = bounce?.['code'] as string | undefined;
  const hard = (bounce?.['type'] as string | undefined)?.toLowerCase() === 'permanent';
  return addresses.map((address) => ({
    type: 'bounced',
    eventId: `${eventId}:${address}`,
    address,
    hard,
    ...(code && { code }),
    ...from,
  }));
}

function checkedDownload(url: unknown, size: unknown): string {
  if (typeof url !== 'string' || !url) throw new Error('Attachment has no download address');
  if (!url.startsWith('https://')) throw new Error('Attachment address is not https');
  if (typeof size === 'number' && size > MAX_ATTACHMENT_BYTES) throw new AttachmentTooLargeError();
  return url;
}

type Call = (path: string, init: { method: string; body?: unknown }, apiKey?: string) => Promise<Response>;

function inboundPart(call: Call, fetchImpl: typeof fetch | undefined): NonNullable<EmailProvider['inbound']> {
  return {
    parse({ rawBody, headers }) {
      return toNotices(readSignedPayload(headers, rawBody));
    },
    async fetch(providerMessageId) {
      const res = await call(`/emails/receiving/${encodeURIComponent(providerMessageId)}`, { method: 'GET' });
      if (!res.ok) throw await failure(res);
      return toInboundMessage(providerMessageId, (await res.json()) as Record<string, unknown>);
    },
    async downloadAttachment(providerMessageId, attachmentId) {
      const meta = await call(
        `/emails/receiving/${encodeURIComponent(providerMessageId)}/attachments/${encodeURIComponent(attachmentId)}`,
        { method: 'GET' },
      );
      if (!meta.ok) throw await failure(meta);
      const info = (await meta.json()) as Record<string, unknown>;
      const url = checkedDownload(info['download_url'], info['size']);
      const file = await (fetchImpl ?? fetch)(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
      if (!file.ok) throw new Error(`Attachment download failed with ${file.status}`);
      if (Number(file.headers?.get('content-length') ?? 0) > MAX_ATTACHMENT_BYTES) throw new AttachmentTooLargeError();
      const bytes = Buffer.from(await file.arrayBuffer());
      if (bytes.length > MAX_ATTACHMENT_BYTES) throw new AttachmentTooLargeError();
      return bytes;
    },
  };
}

export function createResendProvider(deps: { fetch?: typeof fetch } = {}): EmailProvider {
  const call = (path: string, init: { method: string; body?: unknown }, apiKey?: string) => {
    const key = apiKey ?? process.env['RESEND_API_KEY'];
    if (!key) throw new NotConfiguredError('RESEND_API_KEY is not configured');
    return (deps.fetch ?? fetch)(`${BASE}${path}`, {
      method: init.method,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      ...(init.body !== undefined && { body: JSON.stringify(init.body) }),
    });
  };

  const readDomain = async (path: string, init: { method: string; body?: unknown }): Promise<ProviderDomain> => {
    const res = await call(path, init);
    if (!res.ok) throw await failure(res);
    return toDomain((await res.json()) as ResendDomain);
  };

  return {
    name: 'resend',
    configured: () => Boolean(process.env['RESEND_API_KEY']),
    dnsGuide,

    async checkKey(apiKey) {
      try {
        return (await call('/domains', { method: 'GET' }, apiKey)).ok;
      } catch {
        return false;
      }
    },

    async send(message, options) {
      const to = Array.isArray(message.to) ? message.to : [message.to];
      const res = await call(
        '/emails',
        {
          method: 'POST',
          body: {
            from: fromHeader(message),
            to,
            subject: message.subject,
            ...(message.html && { html: message.html }),
            ...(message.text && { text: message.text }),
            ...(message.replyTo && { reply_to: message.replyTo }),
            ...(message.headers && { headers: message.headers }),
            ...attachmentsFor(message, (a) => ({
              filename: a.filename,
              content: a.content,
              ...(a.contentType && { content_type: a.contentType }),
            })),
          },
        },
        options?.apiKey,
      );
      if (!res.ok) throw new Error(`Resend error ${res.status}: ${await res.text()}`);
      const data = (await res.json()) as Record<string, unknown>;
      return { messageId: String(data['id'] ?? '') };
    },

    domains: {
      register: (name, options) =>
        readDomain('/domains', {
          method: 'POST',
          body: options?.receiving ? { name, capabilities: { sending: 'enabled', receiving: 'enabled' } } : { name },
        }),
      read: (id) => readDomain(`/domains/${id}`, { method: 'GET' }),
      async verify(id) {
        // A refused or failed request is not an error here: the status read that follows reports the outcome.
        const request = call(`/domains/${id}/verify`, { method: 'POST' });
        await request.catch(() => undefined);
      },
      async remove(id) {
        const res = await call(`/domains/${id}`, { method: 'DELETE' });
        if (!res.ok) throw await failure(res);
      },
    },

    events: {
      parse({ rawBody, headers }) {
        return toEvents(headers['svix-id'] ?? '', readSignedPayload(headers, rawBody));
      },
    },

    inbound: inboundPart(call, deps.fetch),
  };
}
