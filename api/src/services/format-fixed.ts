import type { Platform } from '../types/index.js';

type Style = {
  escape: (text: string) => string;
  link: (url: string, label: string) => string;
  bold: (text: string) => string;
  italic: (text: string) => string;
  strike: (text: string) => string;
  code: (text: string) => string;
  block: (text: string) => string;
  heading: (text: string) => string;
  bullet: string;
  quotes?: true;
};

const BOLD = '\u0001';
const ITALIC = '\u0002';
const STRIKE = '\u0003';
const KEPT = '\u0004';
const LINKED = '\u0005';
const LINK = /\[([^\]\n]+)\]\((https?:\/\/[^\s)"<>]+)\)/g;

const identity = (text: string) => text;
const entities = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const boldHeading = (text: string) => `${BOLD}${text}${BOLD}`;
const addressed = (url: string, label: string) => (label === url ? url : `${label} (${url})`);

const SLACK: Style = {
  escape: entities,
  link: (url, label) => `<${url}|${label}>`,
  bold: (t) => `*${t}*`,
  italic: (t) => `_${t}_`,
  strike: (t) => `~${t}~`,
  code: (t) => `\`${t}\``,
  block: (t) => `\`\`\`\n${t}\n\`\`\``,
  heading: boldHeading,
  bullet: '• ',
  quotes: true,
};

const TELEGRAM: Style = {
  escape: entities,
  link: (url, label) => `<a href="${url}">${label}</a>`,
  bold: (t) => `<b>${t}</b>`,
  italic: (t) => `<i>${t}</i>`,
  strike: (t) => `<s>${t}</s>`,
  code: (t) => `<code>${t}</code>`,
  block: (t) => `<pre>${t}</pre>`,
  heading: boldHeading,
  bullet: '• ',
};

const GOOGLE_CHAT: Style = { ...SLACK, escape: identity, link: (url, label) => `<${url}|${label}>` };

const WHATSAPP: Style = {
  ...SLACK,
  escape: identity,
  link: addressed,
  code: (t) => `\`\`\`${t}\`\`\``,
  block: (t) => `\`\`\`${t}\`\`\``,
};

const PLAIN: Style = {
  escape: identity,
  link: addressed,
  bold: identity,
  italic: identity,
  strike: identity,
  code: identity,
  block: identity,
  heading: (t) => t.toUpperCase(),
  bullet: '- ',
};

const STYLES: Partial<Record<Platform, Style>> = {
  slack: SLACK,
  telegram: TELEGRAM,
  google_chat: GOOGLE_CHAT,
  whatsapp: WHATSAPP,
  email: PLAIN,
  sms: PLAIN,
  line: PLAIN,
  viber: PLAIN,
};

function convert(markdown: string, style: Style): string {
  const kept: string[] = [];
  const links: string[] = [];
  const keep = (text: string) => `${KEPT}${kept.push(text) - 1}${KEPT}`;
  let text = markdown
    .replace(/```[^\n]*\n([\s\S]*?)```/g, (_m, code: string) =>
      keep(style.block(style.escape(code.replace(/\n$/, '')))),
    )
    .replace(/```([^\n`]+)```/g, (_m, code: string) => keep(style.code(style.escape(code))))
    .replace(/`([^`\n]+)`/g, (_m, code: string) => keep(style.code(style.escape(code))));
  const shield = (html: string) => `${LINKED}${links.push(html) - 1}${LINKED}`;
  text = style
    .escape(text)
    .replace(LINK, (_m, label: string, url: string) => shield(style.link(url, label)))
    .replace(/https?:\/\/[^\s<>]+/g, (url) => shield(url));
  if (style.quotes) text = text.replace(/^&gt;/gm, '>');
  text = text
    .replace(/^#{1,6}[ \t]+(.+)$/gm, (_m, heading: string) => style.heading(heading.replace(/\*\*|__/g, '')))
    .replace(/^([ \t]*)[-*][ \t]+/gm, (_m, indent: string) => `${indent}${style.bullet}`)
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
    .replace(new RegExp(`${LINKED}(\\d+)${LINKED}`, 'g'), (_m, i: string) => links[Number(i)] ?? '')
    .replace(new RegExp(`${KEPT}(\\d+)${KEPT}`, 'g'), (_m, i: string) => kept[Number(i)] ?? '');
}

export type FixedFormat = { platform: Platform; text: string; payload: { title: string; text: string } };

/**
 * The customer's Markdown in each platform's own syntax, by fixed rules: no AI, no cost, the same result every time.
 * Platforms that read Markdown themselves (Discord, Teams, Mattermost, Rocket.Chat) get the text unchanged.
 */
export function formatFixed(source: string, platform: Platform, title: string): FixedFormat {
  const style = STYLES[platform];
  const text = style ? convert(source, style) : source;
  return { platform, text, payload: { title, text } };
}
