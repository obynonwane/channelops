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

/** What goes into the layout: text already escaped for HTML (or a marker), and the plain-text pieces. */
type Parts = {
  design: DesignContent;
  signature: string;
  ack: boolean;
  subjectHtml: string;
  bodyHtml: string;
  orgNameHtml: string;
  orgName: string;
  subjectPlain: string;
  bodyPlain: string;
};

function cardColumn(p: Parts): string {
  const { design, signature, ack } = p;
  const { accent, text } = design.colors;
  const heading = design.font === 'serif' ? SERIF : SANS;
  const button = ack
    ? `<mj-button href="${MARKERS.confirm}" background-color="${accent}" color="${contrastOn(accent)}" border-radius="8px" font-size="16px" font-weight="600" inner-padding="14px 32px" align="left" padding="8px 0 6px">Confirm you've seen this</mj-button>
<mj-text font-size="14px" padding="6px 0 0">Need more time? <a href="${MARKERS.extend}" style="color:${accent};">Request an extension</a></mj-text>`
    : '';
  const sign = signature.trim() ? `<mj-text padding="12px 0 0">${lines(signature)}</mj-text>` : '';
  return `<mj-text font-family="${heading}" font-size="26px" font-weight="700" line-height="1.25" color="${text}" padding="28px 0 12px">${p.subjectHtml}</mj-text>
<mj-text padding="0">${p.bodyHtml}</mj-text>${button}${sign}<mj-spacer height="20px" />`;
}

function mjmlOf(p: Parts): string {
  const { design } = p;
  const body = design.font === 'serif' ? SERIF : SANS;
  const notice = `You received this message from ${p.orgNameHtml}.<br><a href="${MARKERS.unsubscribe}" style="color:inherit;text-decoration:underline;">Unsubscribe</a> from these messages.`;
  const logo = design.logoUrl ? { url: design.logoUrl, name: p.orgName } : null;
  return `<mjml>
<mj-head>
<mj-title>${p.subjectHtml}</mj-title>
<mj-attributes><mj-all font-family="${body}" /><mj-text font-size="16px" line-height="1.65" color="${design.colors.text}" /></mj-attributes>
</mj-head>
<mj-body background-color="${design.colors.page}" width="600px">
<mj-section padding="16px 0 0" />
${bandSection(design.header, design.colors.page, logo)}
<mj-section background-color="${design.colors.card}" border-radius="12px" padding="0 24px"><mj-column>${cardColumn(p)}</mj-column></mj-section>
${bandSection(design.footer, design.colors.page, null, notice)}
<mj-section padding="0 0 16px" />
</mj-body>
</mjml>`;
}

function plainTextOf(p: Parts): string {
  const ack = p.ack
    ? `\n\nTo confirm you've received and actioned this message:\n${MARKERS.confirm}\n\nNeed more time? ${MARKERS.extend}`
    : '';
  const sign = p.signature.trim() ? `\n\n${p.signature.trim()}` : '';
  const footer = p.design.footer.text.trim() ? `${p.design.footer.text.trim()}\n` : '';
  return `${p.bodyPlain.trim()}${ack}${sign}\n\n---\n${footer}To unsubscribe, visit: ${MARKERS.unsubscribe}`;
}

async function build(p: Parts): Promise<{ html: string; text: string }> {
  const { default: mjml2html } = await import('mjml');
  const { html, errors } = await mjml2html(mjmlOf(p), { validationLevel: 'soft' });
  if (errors.length > 0) throw new Error(`The email could not be built: ${errors[0]?.message ?? 'unknown problem'}`);
  return { html, text: plainTextOf(p) };
}

const measured = (html: string, text: string): RenderedEmail => {
  const bytes = Buffer.byteLength(html);
  return {
    html,
    text,
    bytes,
    tooLarge: bytes > MAX_BYTES,
    warnings: bytes > WARN_BYTES ? [LARGE_WARNING] : [],
  };
};

/** The email for one message, with a marker where each recipient's own links go. */
export async function renderEmail(i: RenderInput): Promise<RenderedEmail> {
  const built = await build({
    design: i.design,
    signature: i.signature,
    ack: i.ack,
    subjectHtml: esc(i.subject),
    bodyHtml: textToHtml(i.bodyText, i.design.colors.accent),
    orgNameHtml: esc(i.orgName),
    orgName: i.orgName,
    subjectPlain: i.subject,
    bodyPlain: i.bodyText,
  });
  return measured(built.html, built.text);
}

/**
 * The layout with markers where the subject, the body, the organisation's name and each recipient's links go, so one
 * render serves every recipient and only the filled parts differ.
 */
export async function renderShell(
  i: Pick<RenderInput, 'design' | 'signature' | 'ack'>,
): Promise<{ html: string; text: string }> {
  return build({
    ...i,
    subjectHtml: MARKERS.subject,
    bodyHtml: MARKERS.body,
    orgNameHtml: MARKERS.orgName,
    orgName: MARKERS.orgName,
    subjectPlain: MARKERS.subject,
    bodyPlain: MARKERS.body,
  });
}
