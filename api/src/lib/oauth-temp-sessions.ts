/**
 * Short-lived in-memory store for OAuth token exchange sessions.
 * Tokens are stored here between the OAuth callback and the user
 * completing the channel picker. Expires after 10 minutes.
 *
 * Not persistent across restarts — that's fine: the user would just
 * need to start the OAuth flow again.
 */

const TTL_MS = 10 * 60 * 1000; // 10 minutes

type OAuthSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // unix ms when access token expires
  orgId: string;
  provider: 'teams' | 'google_chat';
  storedAt: number;
};

const sessions = new Map<string, OAuthSession>();

// Prune expired entries lazily
function prune() {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now - s.storedAt > TTL_MS) sessions.delete(id);
  }
}

export function storeOAuthSession(id: string, data: OAuthSession): void {
  prune();
  sessions.set(id, data);
}

export function getOAuthSession(id: string): OAuthSession | undefined {
  prune();
  return sessions.get(id);
}

export function deleteOAuthSession(id: string): void {
  sessions.delete(id);
}
