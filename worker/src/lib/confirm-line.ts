import { apiPublicUrl } from './web-app-url.js';

/** Platforms whose message carries its own confirm control (a button, or a link in the email's footer). */
const NATIVE_CONFIRM_PLATFORMS = new Set(['slack', 'telegram', 'email']);

/** The message text, with a plain "Confirm: <link>" line when the platform has no control of its own. */
export function withConfirmLine(platform: string, text: string, ackToken: string | null): string {
  if (!ackToken || NATIVE_CONFIRM_PLATFORMS.has(platform)) return text;
  const link = `Confirm: ${apiPublicUrl()}/ack/${ackToken}`;
  // A WhatsApp template parameter cannot hold a line break.
  return platform === 'whatsapp' ? `${text} ${link}` : `${text}\n\n${link}`;
}

/**
 * Cuts a message to a length limit without cutting its confirm line: the text is shortened and the line kept whole, so a
 * long message never ends in half a link.
 */
export function clipKeepingConfirm(body: string, limit: number): string {
  if (body.length <= limit) return body;
  const start = body.lastIndexOf('Confirm: http');
  if (start < 0) return body.slice(0, limit);
  const end = body.indexOf('\n', start);
  const line = body.slice(start, end < 0 ? undefined : end);
  const rest = (body.slice(0, start) + (end < 0 ? '' : body.slice(end))).trimEnd();
  const room = limit - line.length - 2;
  return room > 0 ? `${rest.slice(0, room).trimEnd()}\n\n${line}` : line.slice(0, limit);
}
