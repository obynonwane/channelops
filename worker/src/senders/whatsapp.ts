import { decryptSecret } from '../db/index.js';
import { graphApiBase, metaReason, readMetaError } from '../lib/whatsapp-graph.js';

/** A refusal from Meta. `message` is the plain reason shown to the customer; `code` is Meta's. */
export class WhatsAppSendError extends Error {
  constructor(
    message: string,
    readonly code: number | undefined,
  ) {
    super(message);
    this.name = 'WhatsAppSendError';
  }
}

/** Decrypts the saved token and posts to `/{phoneNumberId}/messages`. Returns the message id Meta gave. */
async function callMessages(
  encryptedToken: string,
  phoneNumberId: string,
  body: Record<string, unknown>,
): Promise<string> {
  const res = await fetch(`${graphApiBase()}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${decryptSecret(encryptedToken)}` },
    body: JSON.stringify({ messaging_product: 'whatsapp', ...body }),
  });
  if (!res.ok) {
    const { code, text } = await readMetaError(res);
    console.warn(`WhatsApp send refused (${code ?? res.status}): ${text}`);
    throw new WhatsAppSendError(metaReason(code, res.status), code);
  }
  const data = (await res.json()) as { messages?: Array<{ id?: unknown }> };
  return String(data.messages?.[0]?.id ?? '');
}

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
  orgName?: string,
): Promise<{ messageId: string }> {
  const prefix = orgName ? `[${orgName}]\n` : '';
  // PRD §8.7: WhatsApp sends first attachment as media, rest as document messages.
  // Text message includes link list for any extras beyond the first.
  const extraUrls = (payload.attachmentUrls ?? []).slice(1);
  const attachmentText = extraUrls.length > 0 ? '\n\nAdditional files:\n' + extraUrls.join('\n') : '';
  const body =
    (payload.title ? `${prefix}*${payload.title}*\n\n${payload.text}` : `${prefix}${payload.text}`) + attachmentText;
  const messageId = await callMessages(encryptedToken, phoneNumberId, {
    to: toPhoneNumber,
    type: 'text',
    text: { body },
  });
  return { messageId };
}

/** The short approved notice for a partner who has not written in the last 24 hours: sender and a one-line title. */
export async function sendWhatsAppTemplate(
  encryptedToken: string,
  phoneNumberId: string,
  toPhoneNumber: string,
  template: { name: string; language: string; sender: string; title: string },
): Promise<{ messageId: string }> {
  const messageId = await callMessages(encryptedToken, phoneNumberId, {
    to: toPhoneNumber,
    type: 'template',
    template: {
      name: template.name,
      language: { code: template.language },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: template.sender },
            { type: 'text', text: template.title },
          ],
        },
      ],
    },
  });
  return { messageId };
}

/** The first attachment, sent after the text. A failure here is not fatal: the text has already gone out. */
export async function sendWhatsAppMediaMessage(opts: {
  phoneNumberId: string;
  token: string;
  to: string;
  url: string;
}): Promise<void> {
  const isImage = /\.(jpg|jpeg|png|gif|webp)$/i.test(opts.url);
  const kind = isImage ? 'image' : 'document';
  try {
    await callMessages(opts.token, opts.phoneNumberId, { to: opts.to, type: kind, [kind]: { link: opts.url } });
  } catch (err) {
    console.warn('WhatsApp attachment was not sent:', err instanceof Error ? err.message : err);
  }
}
