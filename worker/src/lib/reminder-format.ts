type Style = {
  escape: (text: string) => string;
  link: (url: string, label: string) => string;
  bold: (text: string) => string;
  italic: (text: string) => string;
  strike: (text: string) => string;
  code: (text: string) => string;
};

const entities = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const SLACK: Style = {
  escape: entities,
  link: (url, label) => `<${url}|${label}>`,
  bold: (t) => `*${t}*`,
  italic: (t) => `_${t}_`,
  strike: (t) => `~${t}~`,
  code: (t) => `\`${t}\``,
};

const TELEGRAM: Style = {
  escape: entities,
  link: (url, label) => `<a href="${url}">${label}</a>`,
  bold: (t) => `<b>${t}</b>`,
  italic: (t) => `<i>${t}</i>`,
  strike: (t) => `<s>${t}</s>`,
  code: (t) => `<code>${t}</code>`,
};

const BOLD = '\u0001';
const ITALIC = '\u0002';
const STRIKE = '\u0003';
const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)"<>]+)\)/g;

function convert(markdown: string, style: Style): string {
  const codes: string[] = [];
  const links: string[] = [];
  let text = markdown.replace(
    /`([^`\n]+)`/g,
    (_m, code: string) => `\u0004${codes.push(style.code(style.escape(code))) - 1}\u0004`,
  );
  text = style.escape(text);
  text = text.replace(
    LINK,
    (_m, label: string, url: string) => `\u0005${links.push(style.link(url, label)) - 1}\u0005`,
  );
  text = text
    .replace(/^#{1,6}\s+(.+)$/gm, `${BOLD}$1${BOLD}`)
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\*\*(.+?)\*\*|__(.+?)__/g, (_m, a?: string, b?: string) => `${BOLD}${a ?? b}${BOLD}`)
    .replace(/(?<![\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\w)/g, `${ITALIC}$1${ITALIC}`)
    .replace(/(?<![\w_])_(?!\s)([^_\n]+?)(?<!\s)_(?!\w)/g, `${ITALIC}$1${ITALIC}`)
    .replace(/~~(.+?)~~/g, `${STRIKE}$1${STRIKE}`);
  const wrap = (marker: string, apply: (t: string) => string) => {
    text = text.replace(new RegExp(`${marker}([^${marker}]*)${marker}`, 'g'), (_m, inner: string) => apply(inner));
  };
  wrap(BOLD, style.bold);
  wrap(ITALIC, style.italic);
  wrap(STRIKE, style.strike);
  return text
    .replace(/\u0005(\d+)\u0005/g, (_m, i: string) => links[Number(i)] ?? '')
    .replace(/\u0004(\d+)\u0004/g, (_m, i: string) => codes[Number(i)] ?? '');
}

/** A reminder is written once in Markdown; each platform gets it in its own formatting, with no AI call. */
export function formatReminderText(platform: string, markdown: string): string {
  if (platform === 'slack') return convert(markdown, SLACK);
  if (platform === 'telegram') return convert(markdown, TELEGRAM);
  return markdown;
}
