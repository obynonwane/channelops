import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  InvalidPayloadError,
  InvalidSignatureError,
  NotConfiguredError,
  type DnsRecord,
  type EmailEvent,
  type EmailProvider,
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

function toDomain(row: ResendDomain): ProviderDomain {
  return { providerDomainId: row.id, status: row.status, records: row.records ?? [] };
}

function validSignature(headers: Record<string, string>, rawBody: string, secret: string): boolean {
  const id = headers['svix-id'] ?? '';
  const timestamp = headers['svix-timestamp'] ?? '';
  const signature = headers['svix-signature'] ?? '';
  if (!id || !timestamp || !signature) return false;
  const expected = `v1,${createHmac('sha256', secret).update(`${id}.${timestamp}.${rawBody}`).digest('base64')}`;
  return signature.split(' ').some((sig) => {
    try {
      return timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    } catch {
      return false;
    }
  });
}

function toEvents(eventId: string, payload: Record<string, unknown>): EmailEvent[] {
  const type = payload['type'];
  const data = (payload['data'] ?? {}) as Record<string, unknown>;
  const to = data['to'];
  const addresses = (Array.isArray(to) ? to : [to]).filter((a): a is string => typeof a === 'string' && a !== '');
  if (type === 'email.complained') return addresses.map((address) => ({ type: 'complained', eventId, address }));
  if (type !== 'email.bounced') return [];
  const bounce = data['bounce'] as Record<string, unknown> | undefined;
  const code = bounce?.['code'] as string | undefined;
  const hard = (bounce?.['type'] as string | undefined)?.toLowerCase() === 'permanent';
  return addresses.map((address) => ({ type: 'bounced', eventId, address, hard, ...(code && { code }) }));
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
            ...(message.headers && { headers: message.headers }),
            ...(message.attachments &&
              message.attachments.length > 0 && {
                attachments: message.attachments.map((a) => ({
                  filename: a.filename,
                  content: a.content,
                  ...(a.contentType && { content_type: a.contentType }),
                })),
              }),
          },
        },
        options?.apiKey,
      );
      if (!res.ok) throw new Error(`Resend error ${res.status}: ${await res.text()}`);
      const data = (await res.json()) as Record<string, unknown>;
      return { messageId: String(data['id'] ?? '') };
    },

    domains: {
      register: (name) => readDomain('/domains', { method: 'POST', body: { name } }),
      read: (id) => readDomain(`/domains/${id}`, { method: 'GET' }),
      async verify(id) {
        // Verifying is a request to look again; the result is read afterwards, so a refusal here is not an error.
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
        const secret = process.env['RESEND_WEBHOOK_SECRET'];
        if (!secret) throw new NotConfiguredError('Resend webhook is not configured');
        if (!validSignature(headers, rawBody, secret)) throw new InvalidSignatureError();
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(rawBody) as Record<string, unknown>;
        } catch {
          throw new InvalidPayloadError();
        }
        return toEvents(headers['svix-id'] ?? '', payload);
      },
    },
  };
}
