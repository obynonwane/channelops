import { sendEmail } from '../services/mailer.js';

export async function sendEmailMessage(
  fromEmail: string,
  fromName: string,
  toEmail: string,
  payload: { title: string; text: string }
): Promise<{ messageId: string }> {
  const messageId = await sendEmail({
    to: toEmail,
    subject: payload.title || '(no subject)',
    text: payload.text,
    from: fromEmail,
    ...(fromName && { fromName }),
  });
  return { messageId };
}
