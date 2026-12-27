import { attachmentsFor, NotConfiguredError, type EmailProvider, type OutgoingEmail } from './provider.js';

const BASE = 'https://api.resend.com';

function fromHeader(message: OutgoingEmail): string {
  return message.fromName ? `${message.fromName} <${message.from}>` : message.from;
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
  };
}
