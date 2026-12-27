import type { InboundMessage } from '../email-providers/provider.js';

const MAX_TEXT_CHARS = 100_000;

const REPLY_MARKERS = [
  /^on .{3,200}wrote:\s*$/i,
  /^le .{3,200}a écrit\s*:\s*$/i,
  /^am .{3,200}schrieb .{0,100}:\s*$/i,
  /^el .{3,200}escribió:\s*$/i,
  /^-{2,}\s*(original message|forwarded message)\s*-{2,}\s*$/i,
  /^_{5,}\s*$/,
];

const codePoint = (n: number): string => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');

function stripTags(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => codePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, num: string) => codePoint(Number(num)))
    .replace(/&amp;/g, '&');
}

/** The message as plain text: its text part, else its html part turned to text. No html is kept. */
export function plainTextOf(message: Pick<InboundMessage, 'text' | 'html'>): string {
  const raw = message.text?.trim() ? message.text : message.html ? stripTags(message.html) : '';
  return raw.replace(/\r\n?/g, '\n').slice(0, MAX_TEXT_CHARS).trim();
}

/** An Outlook-style `From:` line followed closely by `Sent:`, `Date:`, `To:` or `Subject:`. */
function startsHeaderBlock(lines: string[], i: number): boolean {
  if (!/^from:\s/i.test(lines[i]!.trim())) return false;
  return lines.slice(i + 1, i + 5).some((l) => /^(sent|date|to|subject):/i.test(l.trim()));
}

/** An attribution that a mail client wrapped: `On …` and then `wrote:` on one of the next two lines. */
function startsWrappedAttribution(lines: string[], i: number): boolean {
  if (!/^on\s.{3,200}$/i.test(lines[i]!.trim())) return false;
  return lines.slice(i + 1, i + 3).some((l) => /^.{0,200}wrote:\s*$/i.test(l.trim()));
}

/** What the partner wrote, and the earlier messages quoted under it. Nothing is discarded. */
export function splitReply(text: string): { visible: string; quoted: string } {
  const lines = text.split('\n');
  let cut = lines.findIndex(
    (line, i) =>
      line.startsWith('>') ||
      REPLY_MARKERS.some((m) => m.test(line.trim())) ||
      startsHeaderBlock(lines, i) ||
      startsWrappedAttribution(lines, i),
  );
  if (cut === -1) cut = lines.length;
  const visible = lines.slice(0, cut).join('\n').trim();
  const quoted = lines.slice(cut).join('\n').trim();
  return visible ? { visible, quoted } : { visible: text.trim(), quoted: '' };
}

/** An out-of-office or other automatic message, by the headers that name one. */
export function isAutomatic(headers: Record<string, string>): boolean {
  const auto = headers['auto-submitted']?.trim().toLowerCase();
  if (auto && auto !== 'no') return true;
  if (headers['x-autoreply'] || headers['x-autorespond']) return true;
  return /^(bulk|auto_reply|junk)$/i.test(headers['precedence']?.trim() ?? '');
}
