import { esc, textToHtml } from '../email-layout.js';
import { MARKERS } from './markers.js';
import { SANS, SERIF, bandSection, contrastOn, lines } from './mjml.js';
import type { DesignContent } from './schema.js';

export const WARN_BYTES = 90_000;
export const MAX_BYTES = 100_000;
export const TOO_LARGE_MESSAGE =
  'This email is too large to send. Remove some text or images, or shorten it, and try again.';
export const LARGE_WARNING = 'This email is getting large. Some inboxes, such as Gmail, cut off very long messages.';

export type RenderInput = {
  design: DesignContent;
  signature: string;
  subject: string;
  bodyText: string;
  orgName: string;
  ack: boolean;
};
export type RenderedEmail = { html: string; text: string; bytes: number; warnings: string[]; tooLarge: boolean };

function cardColumn(i: RenderInput): string {
  const { design, signature, subject, bodyText, ack } = i;
  const { accent, text } = design.colors;
  const heading = design.font === 'serif' ? SERIF : SANS;
  const button = ack
    ? `<mj-button href="${MARKERS.confirm}" background-color="${accent}" color="${contrastOn(accent)}" border-radius="8px" font-size="16px" font-weight="600" inner-padding="14px 32px" align="left" padding="8px 0 6px">Confirm you've seen this</mj-button>
<mj-text font-size="14px" padding="6px 0 0">Need more time? <a href="${MARKERS.extend}" style="color:${accent};">Request an extension</a></mj-text>`
    : '';
  const sign = signature.trim() ? `<mj-text padding="12px 0 0">${lines(signature)}</mj-text>` : '';
  return `<mj-text font-family="${heading}" font-size="26px" font-weight="700" line-height="1.25" color="${text}" padding="28px 0 12px">${esc(subject)}</mj-text>
<mj-text padding="0">${textToHtml(bodyText, accent)}</mj-text>${button}${sign}<mj-spacer height="20px" />`;
}

function mjmlOf(i: RenderInput): string {
  const { design, subject, orgName } = i;
  const body = design.font === 'serif' ? SERIF : SANS;
  const notice = `You received this message from ${esc(orgName)}.<br><a href="${MARKERS.unsubscribe}" style="color:inherit;text-decoration:underline;">Unsubscribe</a> from these messages.`;
  const logo = design.logoUrl ? { url: design.logoUrl, name: orgName } : null;
  const preheader = i.bodyText.trim().replace(/\s+/g, ' ').slice(0, 110);
  return `<mjml>
<mj-head>
<mj-title>${esc(subject)}</mj-title>
${preheader ? `<mj-preview>${esc(preheader)}</mj-preview>` : ''}
<mj-attributes><mj-all font-family="${body}" /><mj-text font-size="16px" line-height="1.65" color="${design.colors.text}" /></mj-attributes>
</mj-head>
<mj-body background-color="${design.colors.page}" width="600px">
<mj-section padding="16px 0 0" />
${bandSection(design.header, design.colors.page, logo)}
<mj-section background-color="${design.colors.card}" border-radius="12px" padding="0 24px"><mj-column>${cardColumn(i)}</mj-column></mj-section>
${bandSection(design.footer, design.colors.page, null, notice)}
<mj-section padding="0 0 16px" />
</mj-body>
</mjml>`;
}

export function plainTextOf(i: RenderInput): string {
  const ack = i.ack
    ? `\n\nTo confirm you've received and actioned this message:\n${MARKERS.confirm}\n\nNeed more time? ${MARKERS.extend}`
    : '';
  const sign = i.signature.trim() ? `\n\n${i.signature.trim()}` : '';
  const footer = i.design.footer.text.trim() ? `${i.design.footer.text.trim()}\n` : '';
  return `${i.bodyText.trim()}${ack}${sign}\n\n---\n${footer}To unsubscribe, visit: ${MARKERS.unsubscribe}`;
}

/** Turns a design and a message into the email HTML (with a marker where each recipient's links go) and its plain-text copy. */
export async function renderEmail(i: RenderInput): Promise<RenderedEmail> {
  const { default: mjml2html } = await import('mjml');
  const { html, errors } = await mjml2html(mjmlOf(i), { validationLevel: 'soft' });
  if (errors.length > 0) throw new Error(`The email could not be built: ${errors[0]?.message ?? 'unknown problem'}`);
  const bytes = Buffer.byteLength(html);
  return {
    html,
    text: plainTextOf(i),
    bytes,
    tooLarge: bytes > MAX_BYTES,
    warnings: bytes > WARN_BYTES ? [LARGE_WARNING] : [],
  };
}
