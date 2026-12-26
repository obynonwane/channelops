import { z } from 'zod';
import type { Db } from '../db/index.js';
import { decryptSecret, encryptSecret } from '../lib/secrets.js';
import {
  createPlatformConnection,
  findPendingOwnSlackApp,
  getPlatformConnection,
  refreshPlatformConnection,
} from '../repositories/platform-connections.js';
import {
  OWN_APP_EVENT_INFO,
  OWN_APP_SCOPE_INFO,
  OWN_APP_SCOPE_LIST,
  eventsUrlOf,
  interactionsUrlOf,
  missingScopes,
  ownAppManifest,
  redirectUrlOf,
} from './slack-own-app-setup.js';

export const OWN_APP_SCOPES = OWN_APP_SCOPE_LIST.join(',');

export const ownAppBody = z.object({
  name: z.string().trim().min(1).max(64),
  clientId: z.string().trim().min(1).max(100),
  clientSecret: z.string().trim().min(1).max(200),
  signingSecret: z.string().trim().min(1).max(200),
});

export type OwnAppInput = z.infer<typeof ownAppBody>;

type Meta = Record<string, unknown>;

export { redirectUrlOf, eventsUrlOf };

/** Saves a customer's own Slack app. Its keys are encrypted and never returned; it connects once the app is installed. */
export async function saveOwnSlackApp(
  db: Db,
  orgId: string,
  input: OwnAppInput,
  options?: { reuse?: boolean; managed?: boolean },
) {
  const meta = {
    ownApp: true,
    ...(options?.managed && { managedByChannelOps: true }),
    clientId: input.clientId,
    clientSecret: encryptSecret(input.clientSecret),
    signingSecret: encryptSecret(input.signingSecret),
  };
  const waiting = options?.reuse === false ? undefined : await findPendingOwnSlackApp(db, orgId, input.clientId);
  const connection = waiting
    ? await refreshPlatformConnection(db, waiting.id, orgId, { name: input.name, status: 'pending', meta })
    : await createPlatformConnection(db, { orgId, platform: 'slack', name: input.name, status: 'pending', meta });
  return {
    connectionId: connection.id,
    redirectUrl: redirectUrlOf(connection.id),
    eventsUrl: eventsUrlOf(connection.id),
    interactionsUrl: interactionsUrlOf(connection.id),
  };
}

export type OwnApp = { clientId: string; clientSecret: string; signingSecret: string };

/** The app's keys, or null when this is not an own app or its keys cannot be read. */
export function ownAppKeys(meta: unknown): OwnApp | null {
  const m = (meta ?? {}) as Meta;
  if (m['ownApp'] !== true) return null;
  try {
    const { clientId, clientSecret, signingSecret } = m;
    if (typeof clientId !== 'string' || typeof clientSecret !== 'string' || typeof signingSecret !== 'string')
      return null;
    return { clientId, clientSecret: decryptSecret(clientSecret), signingSecret: decryptSecret(signingSecret) };
  } catch {
    return null;
  }
}

export function ownAppInstallUrl(connectionId: string, keys: OwnApp, state: string): string {
  const params = new URLSearchParams({
    client_id: keys.clientId,
    scope: OWN_APP_SCOPES,
    redirect_uri: redirectUrlOf(connectionId),
    state,
  });
  return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
}

const asObject = (value: unknown): Meta => (value && typeof value === 'object' ? (value as Meta) : {});

function installedMeta(data: Meta): Meta {
  const team = asObject(data['team']);
  return {
    teamId: String(team['id'] ?? ''),
    teamName: String(team['name'] ?? ''),
    botUserId: String(data['bot_user_id'] ?? ''),
    appId: String(data['app_id'] ?? ''),
    grantedScopes: String(data['scope'] ?? OWN_APP_SCOPES)
      .split(',')
      .filter(Boolean),
    token: encryptSecret(String(data['access_token'])),
  };
}

/** Exchanges the code with this app's own keys and stores its bot token and workspace. Returns false when it fails. */
export async function finishOwnAppInstall(
  db: Db,
  orgId: string,
  connectionId: string,
  code: string,
  ask: typeof fetch = fetch,
): Promise<boolean> {
  const conn = await getPlatformConnection(db, connectionId, orgId);
  const keys = conn ? ownAppKeys(conn.meta) : null;
  if (!conn || !keys) return false;
  const res = await ask('https://slack.com/api/oauth.v2.access', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: keys.clientId,
      client_secret: keys.clientSecret,
      code,
      redirect_uri: redirectUrlOf(connectionId),
    }),
  });
  const data = asObject(await res.json().catch(() => ({})));
  if (data['ok'] !== true || typeof data['access_token'] !== 'string') return false;
  await refreshPlatformConnection(db, connectionId, orgId, {
    name: conn.name,
    status: 'active',
    meta: { ...asObject(conn.meta), ...installedMeta(data) },
  });
  return true;
}

/** What the person needs to set the app up in Slack, and what Slack has granted so far. Null when this is not one of the organisation's own apps. */
export async function ownAppSetup(db: Db, orgId: string, connectionId: string) {
  const conn = await getPlatformConnection(db, connectionId, orgId);
  if (!conn || !ownAppKeys(conn.meta)) return null;
  const meta = asObject(conn.meta);
  const installed = conn.status === 'active' && typeof meta['token'] === 'string';
  const granted = Array.isArray(meta['grantedScopes'])
    ? meta['grantedScopes'].filter((x): x is string => typeof x === 'string')
    : [];
  return {
    connectionId: conn.id,
    name: conn.name,
    installed,
    teamName: installed ? String(meta['teamName'] ?? '') : '',
    missingScopes: installed ? missingScopes(granted) : [],
    scopes: OWN_APP_SCOPE_INFO,
    events: OWN_APP_EVENT_INFO,
    redirectUrl: redirectUrlOf(conn.id),
    eventsUrl: eventsUrlOf(conn.id),
    interactionsUrl: interactionsUrlOf(conn.id),
    manifest: ownAppManifest(conn.name, conn.id),
  };
}
