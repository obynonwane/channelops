import { connectionToken } from './telegram-token.js';

type Look = { displayName: string | null; logoUrl: string | null };

/** A customer's own Slack app or Telegram bot speaks under its own name and picture; the organisation's look is no fallback there. */
export function orgLookFor(platform: string, meta: Record<string, unknown> | null | undefined, org: Look): Look {
  const own =
    platform === 'slack'
      ? meta?.['ownApp'] === true
      : platform === 'telegram' && meta?.['sharedBot'] !== true && connectionToken(platform, meta) !== undefined;
  return own ? { displayName: null, logoUrl: null } : org;
}

/** On a channel shared with another company the message still names the organisation, but never carries its logo as an own bot's. */
export function sharedAwareLook(
  platform: string,
  meta: Record<string, unknown> | null | undefined,
  org: Look,
  shared: boolean,
): Look {
  const look = orgLookFor(platform, meta, org);
  return shared ? { displayName: org.displayName, logoUrl: look.logoUrl } : look;
}

/**
 * The bold name line that opens a Telegram message. A customer's own bot already shows its name above the message, so it
 * has none; the shared bot has it only when the organisation turned it on. A channel shared with another company always has it.
 */
export function telegramNameLine(
  meta: Record<string, unknown> | null | undefined,
  channelIsShared: boolean,
  displayName: string | null | undefined,
): string | null {
  const name = displayName || null;
  if (channelIsShared) return name;
  if (meta?.['sharedBot'] === false) return null;
  return meta?.['showNameLine'] === true ? name : null;
}

/** The look a send uses, with a Telegram message's name line decided; other platforms are unchanged. */
export function withTelegramNameLine<T extends { displayName: string | null }>(
  platform: string,
  look: T,
  meta: Record<string, unknown> | null | undefined,
  channelIsShared: boolean,
): T {
  return platform === 'telegram'
    ? { ...look, displayName: telegramNameLine(meta, channelIsShared, look.displayName) }
    : look;
}
