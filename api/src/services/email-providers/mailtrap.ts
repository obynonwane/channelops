import type { EmailProvider } from './provider.js';

export const mailtrapProvider: EmailProvider = {
  name: 'mailtrap',
  async send(message) {
    const apiToken = process.env['MAILTRAP_API_TOKEN'];
    const inboxId = process.env['MAILTRAP_INBOX_ID'];
    const recipients = Array.isArray(message.to) ? message.to : [message.to];

    // Not configured: fall back to stdout (local dev with no account).
    if (!apiToken || !inboxId) {
      console.log(`[mailer:dev] To: ${recipients.join(', ')} | Subject: ${message.subject}`);
      if (message.text) console.log(`[mailer:dev] Body:\n${message.text}`);
      return { messageId: 'dev-stdout' };
    }

    const res = await fetch(`https://sandbox.api.mailtrap.io/api/send/${inboxId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: { email: message.from, name: message.fromName ?? process.env['APP_NAME'] ?? 'ChannelOps' },
        to: recipients.map((email) => ({ email })),
        subject: message.subject,
        ...(message.html && { html: message.html }),
        ...(message.text && { text: message.text }),
        ...(message.headers && { headers: message.headers }),
        ...(message.attachments &&
          message.attachments.length > 0 && {
            attachments: message.attachments.map((a) => ({
              filename: a.filename,
              content: a.content,
              ...(a.contentType && { type: a.contentType }),
            })),
          }),
      }),
    });
    if (!res.ok) throw new Error(`MailTrap error ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as Record<string, unknown>;
    const ids = data['message_ids'];
    return { messageId: String((Array.isArray(ids) ? ids[0] : undefined) ?? data['id'] ?? '') };
  },
};
