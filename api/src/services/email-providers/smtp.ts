import nodemailer from 'nodemailer';
import type { EmailProvider, OutgoingEmail } from './provider.js';

interface SmtpTarget {
  host: string;
  port: number;
  auth?: { user: string; pass: string };
}

const forcedMailpit = (): boolean => process.env['EMAIL_PROVIDER'] === 'mailpit';

const smtpHost = (): string | undefined => process.env['DEV_SMTP_HOST']?.trim() || undefined;

function parsePort(value: string | undefined, fallback: number): number {
  const text = value?.trim();
  const port = text ? Number(text) : fallback;
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error(`The SMTP port "${text}" is not a valid port number`);
  return port;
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

async function sendViaSmtp(message: OutgoingEmail): Promise<string> {
  const { host, port, auth } = smtpTarget();
  const transporter = nodemailer.createTransport({ host, port, secure: port === 465, ...(auth && { auth }) });
  const info = await transporter.sendMail({
    from: message.fromName ? `"${message.fromName}" <${message.from}>` : message.from,
    to: Array.isArray(message.to) ? message.to.join(', ') : message.to,
    subject: message.subject,
    ...(message.html && { html: message.html }),
    ...(message.text && { text: message.text }),
    ...(message.headers && { headers: message.headers }),
    ...(message.attachments &&
      message.attachments.length > 0 && {
        attachments: message.attachments.map((a) => ({
          filename: a.filename,
          content: a.content,
          encoding: 'base64',
          ...(a.contentType && { contentType: a.contentType }),
        })),
      }),
  });
  return String(info.messageId ?? '');
}

function logToConsole(message: OutgoingEmail): string {
  const recipients = Array.isArray(message.to) ? message.to.join(', ') : message.to;
  console.log(
    `[mailer:dev] Nothing is listening on the default Mailpit address localhost:1025 (docker compose up mailpit). To: ${recipients} | Subject: ${message.subject}`,
  );
  return 'dev-stdout';
}

/** A refused connection to the default local Mailpit address (no host or port set for it) must not break the request. */
async function sendViaSmtpOrConsole(message: OutgoingEmail): Promise<string> {
  const chosen = process.env['EMAIL_PROVIDER'];
  const customMailpit = Boolean(process.env['MAILPIT_SMTP_HOST']?.trim() || process.env['MAILPIT_SMTP_PORT']?.trim());
  const usingDefaultMailpit = forcedMailpit() ? !customMailpit : !smtpHost() && !chosen;
  try {
    return await sendViaSmtp(message);
  } catch (err) {
    if (usingDefaultMailpit && (err as { code?: string }).code === 'ECONNREFUSED') return logToConsole(message);
    throw err;
  }
}

export const smtpProvider: EmailProvider = {
  name: 'smtp',
  async send(message) {
    return { messageId: await sendViaSmtpOrConsole(message) };
  },
};
