/**
 * Unified email sender (worker copy — mirrors api/src/services/mailer.ts).
 *
 * EMAIL_PROVIDER controls which backend is used. Outside production, email goes to a capture server (Mailpit by default; stdout in tests):
 *   resend    → Resend REST API (production)
 *   mailpit   → Mailpit on localhost:1025 whatever DEV_SMTP_* says (MAILPIT_SMTP_HOST / MAILPIT_SMTP_PORT override)
 *   smtp      → SMTP via nodemailer (dev — uses DEV_SMTP_* vars)
 *   mailtrap  → MailTrap sandbox REST API (legacy dev)
 *
 * Auto-detection (EMAIL_PROVIDER unset):
 *   production              → resend
 *   dev                     → smtp: DEV_SMTP_HOST, or Mailpit on localhost:1025 when unset
 *   test, or dev with only MAILTRAP_API_TOKEN set → mailtrap (stdout if no token), unless DEV_SMTP_HOST is set
 *
 * Required env vars:
 *   Resend:  RESEND_API_KEY, EMAIL_FROM
 *   SMTP:    DEV_SMTP_HOST, DEV_SMTP_PORT, DEV_SMTP_USERNAME, DEV_SMTP_PASSWORD, EMAIL_FROM
 *   Mailtrap REST: MAILTRAP_API_TOKEN, MAILTRAP_INBOX_ID, EMAIL_FROM
 */

import nodemailer from 'nodemailer';
import { withBrandedLayout } from './email-layout.js';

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
  /** Send the text as a plain message with no branded layout, for a person-to-person message. */
  plain?: boolean;
  from?: string;
  fromName?: string;
  headers?: Record<string, string>;
  attachments?: EmailAttachment[];
}

const forcedMailpit = (): boolean => process.env['EMAIL_PROVIDER'] === 'mailpit';

const smtpHost = (): string | undefined => process.env['DEV_SMTP_HOST']?.trim() || undefined;

function resolveProvider(): 'resend' | 'smtp' | 'mailtrap' {
  const explicit = process.env['EMAIL_PROVIDER'];
  if (explicit === 'mailpit') return 'smtp';
  if (explicit === 'resend' || explicit === 'smtp' || explicit === 'mailtrap') return explicit;
  if (process.env['NODE_ENV'] === 'production') return 'resend';
  if (!smtpHost() && (process.env['NODE_ENV'] === 'test' || process.env['MAILTRAP_API_TOKEN'])) return 'mailtrap';
  return 'smtp';
}

interface SmtpTarget {
  host: string;
  port: number;
  auth?: { user: string; pass: string };
}

function smtpTarget(): SmtpTarget {
  if (forcedMailpit()) {
    const host = process.env['MAILPIT_SMTP_HOST']?.trim() || 'localhost';
    return { host, port: parsePort(process.env['MAILPIT_SMTP_PORT'], 1025) };
  }
  const user = process.env['DEV_SMTP_USERNAME'];
  const pass = process.env['DEV_SMTP_PASSWORD'];
  if (Boolean(user) !== Boolean(pass)) {
    throw new Error('DEV_SMTP_USERNAME and DEV_SMTP_PASSWORD must be set together, or both left empty (Mailpit)');
  }
  return {
    host: smtpHost() ?? 'localhost',
    port: parsePort(process.env['DEV_SMTP_PORT'], smtpHost() ? 587 : 1025),
    ...(user && pass && { auth: { user, pass } }),
  };
}

function parsePort(value: string | undefined, fallback: number): number {
  const text = value?.trim();
  const port = text ? Number(text) : fallback;
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error(`The SMTP port "${text}" is not a valid port number`);
  return port;
}

async function sendViaSmtp(payload: EmailPayload): Promise<string> {
  const { host, port, auth } = smtpTarget();

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    ...(auth && { auth }),
  });

  const defaultFrom = process.env['EMAIL_FROM'] ?? 'noreply@channelops.io';
  const from = payload.fromName
    ? `"${payload.fromName}" <${payload.from ?? defaultFrom}>`
    : (payload.from ?? defaultFrom);

  const info = await transporter.sendMail({
    from,
    to: Array.isArray(payload.to) ? payload.to.join(', ') : payload.to,
    subject: payload.subject,
    ...(payload.html && { html: payload.html }),
    ...(payload.text && { text: payload.text }),
    ...(payload.headers && { headers: payload.headers }),
    ...(payload.attachments &&
      payload.attachments.length > 0 && {
        attachments: payload.attachments.map((a) => ({
          filename: a.filename,
          content: Buffer.from(a.content, 'base64'),
          contentType: a.content_type,
        })),
      }),
  });

  return String(info.messageId ?? '');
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
      to: (Array.isArray(payload.to) ? payload.to : [payload.to]).map((email) => ({ email })),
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

function logToConsole(payload: EmailPayload): string {
  const recipients = Array.isArray(payload.to) ? payload.to.join(', ') : payload.to;
  console.log(
    `[mailer:dev] Nothing is listening on the default Mailpit address localhost:1025 (docker compose up mailpit). To: ${recipients} | Subject: ${payload.subject}`,
  );
  return 'dev-stdout';
}

/** A refused connection to the default local Mailpit address (no host or port set for it) must not break the request. */
async function sendViaSmtpOrConsole(payload: EmailPayload): Promise<string> {
  const chosen = process.env['EMAIL_PROVIDER'];
  const customMailpit = Boolean(process.env['MAILPIT_SMTP_HOST']?.trim() || process.env['MAILPIT_SMTP_PORT']?.trim());
  const usingDefaultMailpit = forcedMailpit() ? !customMailpit : !smtpHost() && !chosen;
  try {
    return await sendViaSmtp(payload);
  } catch (err) {
    if (usingDefaultMailpit && (err as { code?: string }).code === 'ECONNREFUSED') return logToConsole(payload);
    throw err;
  }
}

/** False only when the mailer would use Resend and no Resend key is set. */
export function emailConfigured(): boolean {
  return resolveProvider() !== 'resend' || Boolean(process.env['RESEND_API_KEY']);
}

export async function sendEmail(unbranded: EmailPayload, apiKeyOverride?: string): Promise<string> {
  const html = unbranded.plain ? undefined : withBrandedLayout(unbranded);
  const payload: EmailPayload = html ? { ...unbranded, html } : unbranded;
  const provider = resolveProvider();
  if (provider === 'smtp') return sendViaSmtpOrConsole(payload);
  if (provider === 'mailtrap') return sendViaMailtrap(payload);
  return sendViaResend(payload, apiKeyOverride);
}
