const ALLOWED = new Set([
  'b',
  'i',
  'u',
  's',
  'code',
  'pre',
  'a',
  'strong',
  'em',
  'ins',
  'strike',
  'del',
  'blockquote',
  'tg-spoiler',
]);
const SAFE_LINK = /^(https?|tg):/i;
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s[^<>]*)?)>/g;
const BARE_AMPERSAND = /&(?!(?:amp|lt|gt|quot|#\d+|#x[0-9a-fA-F]+);)/g;
const CLOSER_RESERVE_MIN = 1000;

export const TELEGRAM_PART_LIMIT = 4000;

interface Open {
  name: string;
  raw: string;
}

function escapeText(text: string): string {
  return text.replace(BARE_AMPERSAND, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeLiteral(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function linkTarget(attributes: string): string | null {
  const href = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attributes);
  const target = href?.[1] ?? href?.[2];
  return target && SAFE_LINK.test(target.trim()) ? target.trim() : null;
}

function openingTag(name: string, attributes: string): string | null {
  if (name !== 'a') return `<${name}>`;
  const target = linkTarget(attributes);
  return target ? `<a href="${target.replace(BARE_AMPERSAND, '&amp;').replace(/"/g, '&quot;')}">` : null;
}

interface Entry {
  name: string;
  emit: boolean;
}

/** Closes tags until `size` are left open, returning the closing tags that were written. */
function closeTo(stack: Entry[], size: number): string {
  let out = '';
  while (stack.length > size) {
    const closed = stack.pop()!;
    if (closed.emit) out += `</${closed.name}>`;
  }
  return out;
}

function closingTag(stack: Entry[], name: string): string {
  const index = stack.map((entry) => entry.name).lastIndexOf(name);
  return index === -1 ? '' : closeTo(stack, index);
}

function openingAllowed(stack: Entry[], name: string, attributes: string): string {
  const tag = openingTag(name, attributes);
  stack.push({ name, emit: tag !== null });
  return tag ?? '';
}

function oneTag(stack: Entry[], raw: string, slash: string, name: string, attributes: string): string {
  if (name === 'br' && !slash) return '\n';
  if (!ALLOWED.has(name)) return escapeLiteral(raw);
  return slash ? closingTag(stack, name) : openingAllowed(stack, name, attributes);
}

/** Keeps only the tags Telegram accepts, shows every other tag as text, and closes what was left open. */
export function sanitizeTelegramHtml(html: string): string {
  const stack: Entry[] = [];
  let out = '';
  let last = 0;
  for (const match of html.matchAll(TAG)) {
    out += escapeText(html.slice(last, match.index));
    last = match.index + match[0].length;
    const [raw, slash = '', name = '', attributes = ''] = match;
    out += oneTag(stack, raw, slash, name.toLowerCase(), attributes);
  }
  return out + escapeText(html.slice(last)) + closeTo(stack, 0);
}

function codePoint(code: number, original: string): string {
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : original;
}

/** The text without tags, for the message Telegram could not read as formatted. */
export function stripTelegramHtml(html: string): string {
  return html
    .replace(/<a href="([^"]*)">([\s\S]*?)<\/a>/g, (_all, href: string, text: string) => `${text} (${href})`)
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (all, code: string) => codePoint(Number(code), all))
    .replace(/&#x([0-9a-fA-F]+);/g, (all, code: string) => codePoint(parseInt(code, 16), all))
    .replace(/&amp;/g, '&');
}

function stackAfter(start: Open[], text: string): Open[] {
  const stack = [...start];
  for (const match of text.matchAll(TAG)) {
    const name = match[2]!.toLowerCase();
    if (match[1]) {
      const index = stack.map((entry) => entry.name).lastIndexOf(name);
      if (index !== -1) stack.length = index;
    } else {
      stack.push({ name, raw: match[0] });
    }
  }
  return stack;
}

const openers = (stack: Open[]) => stack.map((entry) => entry.raw).join('');
const closers = (stack: Open[]) =>
  [...stack]
    .reverse()
    .map((entry) => `</${entry.name}>`)
    .join('');

function insideMarkup(text: string, position: number): boolean {
  const lt = text.lastIndexOf('<', position);
  const gt = text.lastIndexOf('>', position);
  if (lt > gt) return true;
  const amp = text.lastIndexOf('&', position);
  return amp !== -1 && amp > text.lastIndexOf(';', position) && position - amp < 12;
}

/** The last place within `budget` characters where the text can be cut, and how much of it to drop. */
function cutPoint(rest: string, budget: number): { at: number; skip: number } {
  for (const separator of ['\n\n', '\n', ' ']) {
    let at = rest.lastIndexOf(separator, budget - separator.length);
    while (at > 0 && insideMarkup(rest, at)) at = rest.lastIndexOf(separator, at - 1);
    if (at > 0) return { at, skip: separator.length };
  }
  let at = budget;
  while (at > 1 && insideMarkup(rest, at - 1)) at -= 1;
  const before = rest.charCodeAt(at - 1);
  if (at > 1 && before >= 0xd800 && before <= 0xdbff) at -= 1;
  return { at: Math.max(at, 1), skip: 0 };
}

/** Splits at blank lines, then lines, then spaces; closes open tags at the end of a part and opens them again in the next. */
export function splitTelegramHtml(html: string, limit = TELEGRAM_PART_LIMIT): string[] {
  const parts: string[] = [];
  let rest = html;
  while (rest.length > 0) {
    if (rest.length <= limit) {
      parts.push(rest);
      break;
    }
    let budget = limit;
    let cut = cutPoint(rest, budget);
    let after = stackAfter([], rest.slice(0, cut.at));
    while (cut.at + closers(after).length > limit && budget > CLOSER_RESERVE_MIN) {
      budget -= cut.at + closers(after).length - limit;
      cut = cutPoint(rest, Math.max(budget, 1));
      after = stackAfter([], rest.slice(0, cut.at));
    }
    parts.push(rest.slice(0, cut.at) + closers(after));
    const next = openers(after) + rest.slice(cut.at + cut.skip).replace(/^[\n ]+/, '');
    if (next === openers(after)) break;
    if (next.length >= rest.length)
      throw new Error('This announcement could not be split into messages Telegram accepts.');
    rest = next;
  }
  return parts.filter((part) => part.trim().length > 0);
}

const escapeHeading = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The bold organisation and title lines that open every announcement message, or '' when there is neither. */
export function telegramHeading(title: string, displayName: string | null | undefined): string {
  const orgLine = displayName ? `<b>${escapeHeading(displayName)}</b>\n` : '';
  return title ? `${orgLine}<b>${escapeHeading(title)}</b>\n\n` : orgLine;
}
