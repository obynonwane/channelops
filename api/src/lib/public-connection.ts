/** Fields of a connection's meta that a client may see. Anything not listed (tokens, webhook URLs, secrets, OAuth data) is dropped. */
const PUBLIC_META = [
  'teamId',
  'teamName',
  'botUserId',
  'grantedScopes',
  'guildId',
  'guildName',
  'channelId',
  'channelName',
  'mode',
  'serverUrl',
  'serverVersion',
  'botName',
  'own',
  'spaceName',
  'domain',
  'fromName',
  'fromEmail',
  'dnsVerified',
  'phoneNumber',
  'phoneNumberId',
  'wabaId',
  'displayName',
  'fromNumber',
  'authType',
  'expiresAt',
  'connectedViaLink',
] as const;

/** A connection as a client may see it: its meta reduced to what the screen shows, never a credential, even encrypted. */
export function publicConnection<T extends { meta?: unknown }>(
  connection: T,
): Omit<T, 'meta'> & { meta?: Record<string, unknown> } {
  const { meta: stored, ...rest } = connection;
  if (!('meta' in connection)) return rest;
  const meta = (stored ?? {}) as Record<string, unknown>;
  const visible: Record<string, unknown> = {};
  for (const key of PUBLIC_META) if (key in meta) visible[key] = meta[key];
  return { ...rest, meta: visible };
}
