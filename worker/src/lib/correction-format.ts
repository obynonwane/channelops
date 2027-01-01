/** Turns the composer's Markdown into each platform's format by fixed rules, so a correction needs no AI call. */

interface Renderer {
  text(raw: string): string;
  bold(inner: string): string;
  italic(inner: string): string;
  strike(inner: string): string;
  code(raw: string): string;
  link(label: string, url: string): string;
  heading(inner: string): string;
  bullet(inner: string): string;
  quote(lines: string[]): string;
  fence(raw: string): string;
}

const INLINE =
  /https?:\/\/[^\s)]+|`([^`\n]+)`|\[([^\]\n]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|~~(.+?)~~|\*(?=\S)([^*\n]*?\S)\*|(?<![A-Za-z0-9])_(?=\S)([^_\n]*?\S)_(?![A-Za-z0-9])/g;

function inline(r: Renderer, text: string): string {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    out += r.text(text.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[0].startsWith('http')) out += r.text(m[0]);
    else if (m[1] !== undefined) out += r.code(m[1]);
    else if (m[2] !== undefined && m[3] !== undefined) out += r.link(inline(r, m[2]), m[3]);
    else if (m[4] !== undefined) out += r.bold(inline(r, m[4]));
    else if (m[5] !== undefined) out += r.strike(inline(r, m[5]));
    else out += r.italic(inline(r, m[6] ?? m[7] ?? ''));
  }
  return out + r.text(text.slice(last));
}

function lines(r: Renderer, block: string): string {
  const out: string[] = [];
  let quoted: string[] = [];
  const flush = () => {
    if (quoted.length) out.push(r.quote(quoted));
    quoted = [];
  };
  for (const line of block.split('\n')) {
    const quote = /^>\s?(.*)$/.exec(line);
    if (quote) {
      quoted.push(inline(r, quote[1] ?? ''));
      continue;
    }
    flush();
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (heading) out.push(r.heading(inline(r, heading[1] ?? '')));
    else if (bullet) out.push(r.bullet(inline(r, bullet[1] ?? '')));
    else out.push(inline(r, line));
  }
  flush();
  return out.join('\n');
}

function render(r: Renderer, source: string): string {
  const parts = source.split(/```(?:[A-Za-z0-9_+-]*\n)?([\s\S]*?)```/g);
  return parts.map((part, i) => (i % 2 === 1 ? r.fence(part.replace(/\n$/, '')) : lines(r, part))).join('');
}

const slack: Renderer = {
  text: (raw) => raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
  bold: (s) => `*${s}*`,
  italic: (s) => `_${s}_`,
  strike: (s) => `~${s}~`,
  code: (raw) => `\`${slack.text(raw)}\``,
  link: (label, url) => `<${slack.text(url)}|${label}>`,
  heading: (s) => `*${s}*`,
  bullet: (s) => `• ${s}`,
  quote: (ls) => ls.map((l) => `> ${l}`).join('\n'),
  fence: (raw) => `\`\`\`${slack.text(raw)}\`\`\``,
};

const telegram: Renderer = {
  text: (raw) => raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
  bold: (s) => `<b>${s}</b>`,
  italic: (s) => `<i>${s}</i>`,
  strike: (s) => `<s>${s}</s>`,
  code: (raw) => `<code>${telegram.text(raw)}</code>`,
  link: (label, url) => `<a href="${telegram.text(url).replace(/"/g, '&quot;')}">${label}</a>`,
  heading: (s) => `<b>${s}</b>`,
  bullet: (s) => `• ${s}`,
  quote: (ls) => `<blockquote>${ls.join('\n')}</blockquote>`,
  fence: (raw) => `<pre>${telegram.text(raw)}</pre>`,
};

export function toSlack(source: string): string {
  return render(slack, source);
}

export function toTelegram(source: string): string {
  return render(telegram, source);
}

/** Discord reads the composer's Markdown as written. */
export function toDiscord(source: string): string {
  return source;
}
