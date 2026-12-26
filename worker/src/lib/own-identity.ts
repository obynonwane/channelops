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
