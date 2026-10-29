import { decryptSecret } from '../db/index.js';

const META_API_BASE = 'https://graph.facebook.com/v19.0';

/**
 * Send a WhatsApp text message via Meta Cloud API.
 *
 * @param encryptedToken - Encrypted Meta access token (from platformConnection.meta.token)
 * @param phoneNumberId  - The sending WA Business phone number ID (from platformConnection.meta.phoneNumberId)
 * @param toPhoneNumber  - Recipient's E.164 phone number (channel.externalId)
 * @param payload        - { title, text } from the announcement variant
 */
export async function sendWhatsAppMessage(
  encryptedToken: string,
  phoneNumberId: string,
  toPhoneNumber: string,
  payload: { title: string; text: string; attachmentUrls?: string[] },
  orgName?: string
): Promise<{ messageId: string }> {
  const token = decryptSecret(encryptedToken);

  const prefix = orgName ? `[${orgName}]\n` : '';
  // PRD §8.7: WhatsApp sends first attachment as media, rest as document messages.
  // Text message includes link list for any extras beyond the first.
  const extraUrls = (payload.attachmentUrls ?? []).slice(1);
  const attachmentText = extraUrls.length > 0 ? '\n\nAdditional files:\n' + extraUrls.join('\n') : '';
  const body = (payload.title
    ? `${prefix}*${payload.title}*\n\n${payload.text}`
    : `${prefix}${payload.text}`) + attachmentText;

  const res = await fetch(`${META_API_BASE}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: toPhoneNumber,
      type: 'text',
      text: { body },
    }),
  });

  if (!res.ok) {
    const err = (await res.json()) as Record<string, unknown>;
    const msg = (err['error'] as Record<string, unknown> | undefined)?.['message'];
    throw new Error(`WhatsApp send error: ${String(msg ?? res.status)}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const messages = data['messages'] as Array<Record<string, unknown>> | undefined;
  const messageId = String(messages?.[0]?.['id'] ?? '');

  return { messageId };
}
