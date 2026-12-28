import { esc } from '../email-layout.js';
import type { Block, LeafBlock, TableBlock } from './blocks.js';
import { contrastOn, lines, mix } from './mjml.js';

export type BlockContext = { accent: string; text: string; card: string; bodyHtml: string };

type Styled = {
  background: string | null;
  padding: 'none' | 'small' | 'medium' | 'large';
  align: 'left' | 'center' | 'right';
};

const VERTICAL = { none: 0, small: 8, medium: 16, large: 32 } as const;
const IMAGE_WIDTH = { small: '160px', medium: '320px', full: '' } as const;

const padOf = (s: Styled) => `${VERTICAL[s.padding]}px ${s.background ? 20 : 0}px`;
const section = (background: string | null, inner: string) =>
  `<mj-section${background ? ` background-color="${background}"` : ''} padding="0"><mj-column>${inner}</mj-column></mj-section>`;

const linked = (value: string, color: string) =>
  value
    .split(/(https?:\/\/[^\s<>"]+)/)
    .map((piece, i) =>
      i % 2 === 1
        ? `<a href="${esc(piece)}" style="color:${color};word-break:break-all;">${esc(piece)}</a>`
        : esc(piece),
    )
    .join('');

function leafMjml(b: LeafBlock, c: BlockContext): string {
  const padding = padOf(b);
  if (b.type === 'text')
    return `<mj-text align="${b.align}" padding="${padding}">${lines(b.text).replace(/(https?:\/\/[^\s<>"]+)/g, (u) => `<a href="${u}" style="color:${c.accent};">${u}</a>`)}</mj-text>`;
  if (b.type === 'button')
    return `<mj-button href="${esc(b.url)}" align="${b.align}" background-color="${c.accent}" color="${contrastOn(c.accent)}" border-radius="10px" font-size="15px" font-weight="600" inner-padding="14px 30px" padding="${padding}">${esc(b.label)}</mj-button>`;
  const width = IMAGE_WIDTH[b.width];
  const link = b.link ? ` href="${esc(b.link)}"` : '';
  return `<mj-image src="${esc(b.url)}" alt="${b.decorative ? '' : esc(b.alt)}" align="${b.align}"${width ? ` width="${width}"` : ''}${link} padding="${padding}" />`;
}

function tableHtml(t: TableBlock, c: BlockContext): string {
  const border = mix(c.text, c.card, 0.85);
  const stripe = mix(c.text, c.card, 0.96);
  const cell = (value: string, col: number, tag: 'th' | 'td', shade: boolean) =>
    `<${tag} align="${t.aligns[col]}" valign="top"${shade ? ` bgcolor="${stripe}"` : ''} style="border-bottom:${tag === 'th' ? `2px solid ${c.accent}` : `1px solid ${border}`};">${linked(value, c.accent)}</${tag}>`;
  const body = t.rows
    .map((row, r) => {
      const head = t.header && r === 0;
      const shade = t.striped && !head && (t.header ? r : r + 1) % 2 === 0;
      return `<tr>${row.map((v, col) => cell(v, col, head ? 'th' : 'td', shade)).join('')}</tr>`;
    })
    .join('');
  const wide = t.aligns.length > 4;
  return `<div style="overflow-x:auto;-webkit-overflow-scrolling:touch;"><table role="presentation" cellpadding="10" cellspacing="0" style="width:100%;${wide ? 'min-width:520px;' : ''}border-collapse:collapse;font-size:14px;line-height:1.5;">${body}</table></div>`;
}

function blockMjml(b: Block, c: BlockContext): string {
  if (b.type === 'message')
    return section(b.background, `<mj-text padding="${padOf(b)}" align="${b.align}">${c.bodyHtml}</mj-text>`);
  if (b.type === 'divider')
    return section(
      b.background,
      `<mj-divider border-width="1px" border-color="${mix(c.text, c.card, 0.85)}" padding="${padOf(b)}" />`,
    );
  if (b.type === 'spacer') return section(null, `<mj-spacer height="${VERTICAL[b.size] * 2 + 8}px" />`);
  if (b.type === 'table') return section(b.background, `<mj-text padding="${padOf(b)}">${tableHtml(b, c)}</mj-text>`);
  if (b.type === 'columns') {
    const width = `${Math.floor(100 / b.columns.length)}%`;
    const cols = b.columns.map(
      (col) => `<mj-column width="${width}">${col.map((l) => leafMjml(l, c)).join('')}</mj-column>`,
    );
    return `<mj-section${b.background ? ` background-color="${b.background}"` : ''} padding="0">${cols.join('')}</mj-section>`;
  }
  return section(b.background, leafMjml(b, c));
}

/** One section for each block; the message goes first when the blocks leave it out. */
export function blocksMjml(blocks: Block[], c: BlockContext): string {
  const placed = blocks.some((b) => b.type === 'message')
    ? blocks
    : [{ type: 'message' as const, background: null, padding: 'none' as const, align: 'left' as const }, ...blocks];
  return placed.map((b) => blockMjml(b, c)).join('\n');
}
