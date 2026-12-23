import { apiPublicUrl } from './web-app-url.js';

/** Platforms whose message carries its own confirm control (a button, or a link in the email's footer). */
const NATIVE_CONFIRM_PLATFORMS = new Set(['slack', 'telegram', 'email']);

/** The message text, with a plain "Confirm: <link>" line when the platform has no control of its own. */
export function withConfirmLine(platform: string, text: string, ackToken: string | null): string {
  if (!ackToken || NATIVE_CONFIRM_PLATFORMS.has(platform)) return text;
  return `${text}\n\nConfirm: ${apiPublicUrl()}/ack/${ackToken}`;
}
