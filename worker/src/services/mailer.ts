/**
 * Unified email sender (worker copy — mirrors api/src/services/mailer.ts).
 *
 * EMAIL_PROVIDER controls which backend is used:
 *   resend    → Resend REST API (production)
 *   mailtrap  → MailTrap sandbox API (development / staging)
 *
 * Defaults to 'mailtrap' outside production, 'resend' in production.
 *
 * Required env vars:
 *   Resend:    RESEND_API_KEY, EMAIL_FROM
 *   MailTrap:  MAILTRAP_API_TOKEN, MAILTRAP_INBOX_ID, EMAIL_FROM
 */

export interface EmailAttachment {
  filename: string;
  content: string; // base64
  content_type?: string;
}

export interface EmailPayload {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  from?: string;
  fromName?: string;
  headers?: Record<string, string>;
  attachments?: EmailAttachment[];
}

function resolveProvider(): 'resend' | 'mailtrap' {
  const explicit = process.env['EMAIL_PROVIDER'];
  if (explicit === 'resend' || explicit === 'mailtrap') return explicit;
  return process.env['NODE_ENV'] === 'production' ? 'resend' : 'mailtrap';
}

async function sendViaResend(payload: EmailPayload, apiKeyOverride?: string): Promise<string> {
  const apiKey = apiKeyOverride ?? process.env['RESEND_API_KEY'];
  if (!apiKey) throw new Error('RESEND_API_KEY is required when EMAIL_PROVIDER=resend');

  const defaultFrom = process.env['EMAIL_FROM'] ?? 'noreply@channelops.io';
  const from = payload.fromName
    ? `${payload.fromName} <${payload.from ?? defaultFrom}>`
    : (payload.from ?? defaultFrom);

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: Array.isArray(payload.to) ? payload.to : [payload.to],
      subject: payload.subject,
      ...(payload.html && { html: payload.html }),
      ...(payload.text && { text: payload.text }),
      ...(payload.headers && { headers: payload.headers }),
      ...(payload.attachments && payload.attachments.length > 0 && { attachments: payload.attachments }),
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend error ${res.status}: ${body}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  return String(data['id'] ?? '');
}

async function sendViaMailtrap(payload: EmailPayload): Promise<string> {
  const apiToken = process.env['MAILTRAP_API_TOKEN'];
  const inboxId = process.env['MAILTRAP_INBOX_ID'];

  if (!apiToken || !inboxId) {
    const recipients = Array.isArray(payload.to) ? payload.to.join(', ') : payload.to;
    console.log(`[mailer:dev] To: ${recipients} | Subject: ${payload.subject}`);
    if (payload.text) console.log(`[mailer:dev] Body:\n${payload.text}`);
    return 'dev-stdout';
  }

  const defaultFrom = process.env['EMAIL_FROM'] ?? 'noreply@channelops.io';
  const fromEmail = payload.from ?? defaultFrom;

  const res = await fetch(`https://sandbox.api.mailtrap.io/api/send/${inboxId}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: { email: fromEmail, name: payload.fromName ?? process.env['APP_NAME'] ?? 'ChannelOps' },
      to: (Array.isArray(payload.to) ? payload.to : [payload.to]).map(email => ({ email })),
      subject: payload.subject,
      ...(payload.html && { html: payload.html }),
      ...(payload.text && { text: payload.text }),
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`MailTrap error ${res.status}: ${body}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const ids = data['message_ids'];
  return String((Array.isArray(ids) ? ids[0] : undefined) ?? data['id'] ?? '');
}

export async function sendEmail(payload: EmailPayload, apiKeyOverride?: string): Promise<string> {
  const provider = resolveProvider();
  if (provider === 'mailtrap') {
    return sendViaMailtrap(payload);
  }
  return sendViaResend(payload, apiKeyOverride);
}
