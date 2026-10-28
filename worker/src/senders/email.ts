import { sendEmail } from '../services/mailer.js';

export async function sendEmailMessage(
  fromEmail: string,
  fromName: string,
  toEmail: string,
  payload: { title: string; text: string },
  orgFromName?: string | null
): Promise<{ messageId: string }> {
  // Org-level emailFromName overrides the connection-level fromName.
  const effectiveFromName = orgFromName || fromName;
  const messageId = await sendEmail({
    to: toEmail,
    subject: payload.title || '(no subject)',
    text: payload.text,
    from: fromEmail,
    ...(effectiveFromName && { fromName: effectiveFromName }),
  });
  return { messageId };
}
