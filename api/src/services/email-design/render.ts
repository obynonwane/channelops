import { esc, textToHtml } from '../email-layout.js';
import { MARKERS } from './markers.js';
import { blocksAsText } from './blocks.js';
import { blocksMjml } from './blocks-mjml.js';
import { SANS, SERIF, bandSection, contrastOn, lines, mix } from './mjml.js';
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

function cardParts(p: Parts): { head: string; tail: string } {
  const { design, signature, ack } = p;
  const { accent, text, card } = design.colors;
  const serif = design.font === 'serif';
  const heading = serif ? SERIF : SANS;
  const button = ack
    ? `<mj-button href="${MARKERS.confirm}" background-color="${accent}" color="${contrastOn(accent)}" border-radius="10px" font-size="15px" font-weight="600" letter-spacing="0.02em" inner-padding="15px 34px" align="left" padding="10px 0 8px">Confirm you've seen this</mj-button>
<mj-text font-size="13px" color="${mix(text, card, 0.4)}" padding="6px 0 0">Need more time? <a href="${MARKERS.extend}" style="color:${accent};text-decoration:underline;">Request an extension</a></mj-text>`
    : '';
  const rule = `<mj-divider border-width="3px" border-color="${accent}" width="44px" align="left" padding="0 0 22px" />`;
  const sign = signature.trim()
    ? `<mj-divider border-width="1px" border-color="${mix(text, card, 0.85)}" padding="22px 0 16px" /><mj-text padding="0" color="${mix(text, card, 0.15)}">${lines(signature)}</mj-text>`
    : '';
  const title = `<mj-text font-family="${heading}" font-size="${serif ? 32 : 28}px" font-weight="${serif ? 400 : 700}" letter-spacing="${serif ? '0' : '-0.01em'}" line-height="1.2" color="${text}" padding="0 0 18px">${p.subjectHtml}</mj-text>`;
  return { head: `<mj-spacer height="44px" />${rule}${title}`, tail: `${button}${sign}<mj-spacer height="40px" />` };
}

function cardOf(p: Parts): string {
  const { head, tail } = cardParts(p);
  const { card, text } = p.design.colors;
  const border = `border="1px solid ${mix(text, card, 0.88)}" border-radius="14px"`;
  const blocks = p.design.blocks;
  if (blocks.length === 0)
    return `<mj-section background-color="${card}" ${border} padding="0 44px"><mj-column>${head}
<mj-text padding="0">${p.bodyHtml}</mj-text>${tail}</mj-column></mj-section>`;
  const inner = blocksMjml(blocks, { accent: p.design.colors.accent, text, card, bodyHtml: p.bodyHtml });
  const around = (x: string) => `<mj-section padding="0"><mj-column>${x}</mj-column></mj-section>`;
  return `<mj-wrapper background-color="${card}" ${border} padding="0 44px">${around(head)}
${inner}
${around(`<mj-spacer height="16px" />${tail}`)}</mj-wrapper>`;
}

function mjmlOf(p: Parts): string {
  const { design } = p;
  const { page, card, text } = design.colors;
  const body = design.font === 'serif' ? SERIF : SANS;
  const notice = `You received this message from ${p.orgNameHtml}.<br><a href="${MARKERS.unsubscribe}" style="color:inherit;text-decoration:underline;">Unsubscribe</a> from these messages.`;
  const logo = design.logoUrl ? { url: design.logoUrl, name: p.orgName } : null;
  return `<mjml>
<mj-head>
<mj-title>${p.subjectHtml}</mj-title>
<mj-attributes><mj-all font-family="${body}" /><mj-text font-size="16px" line-height="1.75" color="${text}" /></mj-attributes>
</mj-head>
<mj-body background-color="${page}" width="600px">
<mj-section padding="20px 0 0" />
${bandSection(design.header, page, logo)}
${cardOf(p)}
${bandSection(design.footer, page, null, notice)}
<mj-section padding="0 0 20px" />
</mj-body>
</mjml>`;
}

function plainTextOf(p: Parts): string {
  const ack = p.ack
    ? `\n\nTo confirm you've received and actioned this message:\n${MARKERS.confirm}\n\nNeed more time? ${MARKERS.extend}`
    : '';
  const sign = p.signature.trim() ? `\n\n${p.signature.trim()}` : '';
  const footer = p.design.footer.text.trim() ? `${p.design.footer.text.trim()}\n` : '';
  return `${blocksAsText(p.design.blocks, p.bodyPlain)}${ack}${sign}\n\n---\n${footer}To unsubscribe, visit: ${MARKERS.unsubscribe}`;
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
