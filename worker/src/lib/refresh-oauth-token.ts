/**
 * OAuth token refresh helpers.
 * Called by senders before each send when the stored access token has expired.
 */

const TENANT_ID = () => process.env['TEAMS_TENANT_ID'] ?? 'common';

export async function refreshTeamsToken(opts: {
  refreshToken: string;
  expiresAt: number;
}): Promise<{ accessToken: string; expiresAt: number } | null> {
  // Not expired yet — nothing to do
  if (Date.now() < opts.expiresAt - 60_000) return null;

  const clientId = process.env['TEAMS_CLIENT_ID'];
  const clientSecret = process.env['TEAMS_CLIENT_SECRET'];
  if (!clientId || !clientSecret) return null;

  const res = await fetch(
    `https://login.microsoftonline.com/${TENANT_ID()}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: opts.refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
        scope: 'https://graph.microsoft.com/Channel.ReadBasic.All https://graph.microsoft.com/ChannelMessage.Send offline_access',
      }),
    }
  );

  if (!res.ok) return null;
  const tokens = await res.json() as { access_token: string; expires_in: number };
  return {
    accessToken: tokens.access_token,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
}

export async function refreshGoogleToken(opts: {
  refreshToken: string;
  expiresAt: number;
}): Promise<{ accessToken: string; expiresAt: number } | null> {
  if (Date.now() < opts.expiresAt - 60_000) return null;

  const clientId = process.env['GOOGLE_CHAT_CLIENT_ID'];
  const clientSecret = process.env['GOOGLE_CHAT_CLIENT_SECRET'];
  if (!clientId || !clientSecret) return null;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: opts.refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  if (!res.ok) return null;
  const tokens = await res.json() as { access_token: string; expires_in: number };
  return {
    accessToken: tokens.access_token,
    expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
  };
}
