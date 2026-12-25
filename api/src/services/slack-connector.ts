/**
 * Slack connector — OAuth install flow and channel discovery.
 * Actual message sending happens in the worker (apps/worker/src/senders/slack.ts).
 */

import { WebClient } from '@slack/web-api';
import {
  createPlatformConnection,
  findSlackConnectionByTeam,
  getPlatformConnection,
  listSlackConnectionsForTeamAcrossOrgs,
  refreshPlatformConnection,
  updatePlatformConnectionMeta,
} from '../repositories/platform-connections.js';
import { disconnectConnection } from './connection-disconnect.js';
import { ChannelChoiceError, upsertChannel } from '../repositories/channels.js';
import { audienceIdsFor, type AudienceChoice } from './audiences.js';
import type { Db } from '../db/index.js';
import { getOwnerDb } from '../database.js';
import { apiPublicUrl } from '../lib/public-url.js';
import { decryptSecret, encryptSecret } from '../lib/secrets.js';
import { placeConnectionChannelsInHomeSpace } from './channel-home.js';

const SLACK_REDIRECT_URI = () => `${apiPublicUrl()}/api/connectors/slack/callback`;

// Progressive scopes — Phase 1
const SCOPES = [
  'channels:read',
  'groups:read',
  'channels:join',
  'chat:write',
  'chat:write.public',
  'chat:write.customize', // allows username + icon_url override per message
  'users:read',
  'files:write',
].join(',');

export function buildSlackInstallUrl(state: string, extraScopes?: string[]): string {
  const scope = extraScopes ? [SCOPES, ...extraScopes].join(',') : SCOPES;
  const params = new URLSearchParams({
    client_id: process.env['SLACK_CLIENT_ID'] ?? '',
    scope,
    redirect_uri: SLACK_REDIRECT_URI(),
    state,
  });
  return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
}

export async function exchangeSlackCode(
  db: Db,
  code: string,
  orgId: string,
): Promise<{ connectionId: string; already: boolean }> {
  const res = await fetch('https://slack.com/api/oauth.v2.access', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env['SLACK_CLIENT_ID'] ?? '',
      client_secret: process.env['SLACK_CLIENT_SECRET'] ?? '',
      code,
      redirect_uri: SLACK_REDIRECT_URI(),
    }),
  });

  const data = (await res.json()) as Record<string, unknown>;

  if (!data['ok']) {
    throw new Error(`Slack OAuth error: ${String(data['error'])}`);
  }

  const accessToken = String(data['access_token'] ?? '');
  const teamId = String((data['team'] as Record<string, unknown>)?.['id'] ?? '');
  const teamName = String((data['team'] as Record<string, unknown>)?.['name'] ?? '');
  const botUserId = String(data['bot_user_id'] ?? '');
  const grantedScopes = String((data['scope'] as string | undefined) ?? SCOPES)
    .split(',')
    .filter(Boolean);

  const meta = {
    teamId,
    teamName,
    botUserId,
    grantedScopes,
    // Token is encrypted at rest.
    token: encryptSecret(accessToken),
  };

  const existing = teamId ? await findSlackConnectionByTeam(db, orgId, teamId) : undefined;
  if (existing) {
    const kept = (existing.meta as Record<string, unknown> | null) ?? {};
    await refreshPlatformConnection(db, existing.id, orgId, {
      meta: { ...kept, ...meta },
      name: teamName,
      status: 'active',
    });
    return { connectionId: existing.id, already: true };
  }

  const connection = await createPlatformConnection(db, {
    orgId,
    platform: 'slack',
    name: teamName,
    status: 'active',
    meta,
  });

  return { connectionId: connection.id, already: false };
}

/** A Slack Connect channel counts as shared as soon as the invite is sent, not only once it is accepted. */
function sharedWithAnotherWorkspace(ch: object): boolean {
  const flags = ch as Record<string, unknown>;
  return flags['is_ext_shared'] === true || flags['is_pending_ext_shared'] === true;
}

const SLACK_SCAN_PAGES = 5;
const SLACK_PAGE = 200;

/**
 * One page of a workspace's channels for the selection list, nothing written. Slack cannot search by name, so with `q`
 * the pages are read and filtered here, at most SLACK_SCAN_PAGES of them, and Slack's own cursor says where to go on.
 */
export async function listSlackChannelsPage(
  token: string,
  options: { limit: number; cursor?: string | undefined; q?: string | undefined },
): Promise<{
  channels: Array<{ id: string; name: string; is_member: boolean; is_private: boolean; is_ext_shared: boolean }>;
  nextCursor: string | null;
}> {
  const client = new WebClient(token);
  const needle = options.q?.trim().toLowerCase();
  const channels: Array<{
    id: string;
    name: string;
    is_member: boolean;
    is_private: boolean;
    is_ext_shared: boolean;
  }> = [];
  let cursor = options.cursor;

  for (let read = 0; read < SLACK_SCAN_PAGES; read++) {
    const response = await client.conversations.list({
      types: 'public_channel,private_channel',
      exclude_archived: true,
      limit: needle ? SLACK_PAGE : options.limit,
      ...(cursor && { cursor }),
    });
    for (const ch of response.channels ?? []) {
      if (!ch.id || !ch.name) continue;
      if (needle && !ch.name.toLowerCase().includes(needle)) continue;
      channels.push({
        id: ch.id,
        name: ch.name,
        is_member: ch.is_member ?? false,
        is_private: ch.is_private ?? false,
        is_ext_shared: sharedWithAnotherWorkspace(ch),
      });
    }
    cursor = response.response_metadata?.next_cursor || undefined;
    if (!cursor || !needle || channels.length >= options.limit) break;
  }

  return { channels, nextCursor: cursor ?? null };
}

/** Fetch Slack channels and upsert them into our DB. */
async function tryJoinChannel(client: WebClient, channel: string): Promise<'joined' | 'missing_scope' | 'refused'> {
  try {
    await client.conversations.join({ channel });
    return 'joined';
  } catch (err) {
    return (err as { data?: { error?: unknown } } | null)?.data?.error === 'missing_scope'
      ? 'missing_scope'
      : 'refused';
  }
}

type UpsertArgs = Parameters<typeof upsertChannel>;

/** One channel the choice cannot be applied to is left out and named; the rest of the import goes on. */
async function upsertUnlessRefused(db: UpsertArgs[0], data: UpsertArgs[1], options: UpsertArgs[2]) {
  try {
    return await upsertChannel(db, data, options);
  } catch (err) {
    if (err instanceof ChannelChoiceError) return { refusal: err.message };
    throw err;
  }
}

export async function syncSlackChannels(
  db: Db,
  connectionId: string,
  orgId: string,
  encryptedToken: string,
  options?: { channelIds?: string[]; limit?: number; join?: boolean; audience?: AudienceChoice },
): Promise<{ imported: number; skipped: number; refused: Array<{ name: string; reason: string }> }> {
  const token = decryptSecret(encryptedToken);
  const client = new WebClient(token);

  let cursor: string | undefined;
  let imported = 0;
  let skipped = 0;
  const refused: Array<{ name: string; reason: string }> = [];
  let joinBlocked = options?.join === false;
  const importedIds: string[] = [];
  const max = options?.limit ?? Infinity;
  const filter = options?.channelIds ? new Set(options.channelIds) : null;

  do {
    const response = await client.conversations.list({
      types: 'public_channel,private_channel',
      exclude_archived: true,
      limit: 200,
      ...(cursor && { cursor }),
    });

    for (const ch of response.channels ?? []) {
      if (!ch.id || !ch.name) continue;
      if (filter && !filter.has(ch.id)) {
        skipped++;
        continue;
      }
      if (imported >= max) {
        skipped++;
        continue;
      }
      const row = await upsertUnlessRefused(
        db,
        {
          orgId,
          platformConnectionId: connectionId,
          platform: 'slack',
          externalId: ch.id,
          name: ch.name,
          env: options?.audience?.env ?? 'live',
          isShared: sharedWithAnotherWorkspace(ch),
        },
        {
          revive: options?.join !== false,
          ...(options?.audience && {
            audienceIds: audienceIdsFor(options.audience, ch.id),
            spaceId: options.audience.spaceId,
            assignedBy: options.audience.assignedBy,
          }),
        },
      );
      if ('refusal' in row) {
        refused.push({ name: ch.name, reason: row.refusal });
        continue;
      }
      importedIds.push(row.id);
      if (!ch.is_private && !joinBlocked) {
        joinBlocked = (await tryJoinChannel(client, ch.id)) === 'missing_scope';
        if (joinBlocked)
          console.warn(
            `Slack connection ${connectionId}: could not join public channels; it must be reconnected for channels:join`,
          );
      }
      imported++;
    }

    cursor = response.response_metadata?.next_cursor ?? undefined;
  } while (cursor);

  await placeConnectionChannelsInHomeSpace(db, orgId, connectionId, importedIds);
  return { imported, skipped, refused };
}

async function revokeSlackToken(token: string): Promise<boolean> {
  try {
    const res = await fetch('https://slack.com/api/auth.revoke', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    return ((await res.json()) as { ok?: unknown }).ok === true;
  } catch {
    return false;
  }
}

function storedSlackToken(meta: unknown): string | undefined {
  const encrypted = (meta as { token?: unknown } | null)?.token;
  if (typeof encrypted !== 'string' || encrypted === '') return undefined;
  try {
    return decryptSecret(encrypted);
  } catch {
    return '';
  }
}

async function sharedWithOthers(connectionId: string, meta: unknown): Promise<boolean> {
  const teamId = (meta as { teamId?: unknown } | null)?.teamId;
  if (typeof teamId !== 'string' || teamId === '') return false;
  const sameWorkspace = await listSlackConnectionsForTeamAcrossOrgs(getOwnerDb(), teamId);
  return sameWorkspace.some((other) => other.id !== connectionId && other.status !== 'disconnected');
}

export type SlackDisconnect = { tokenRevoked: boolean; keptForOthers?: boolean };

/**
 * Disconnects a Slack connection, then removes the access at Slack. Slack gives every organisation that installs the
 * app in one workspace the same token, so the token is kept while another connection uses that workspace. If Slack
 * cannot be reached or refuses, the connection is still disconnected and the caller is told the access may be live.
 */
export async function disconnectSlackConnection(
  db: Db,
  orgId: string,
  connectionId: string,
): Promise<'not_found' | SlackDisconnect> {
  const connection = await getPlatformConnection(db, connectionId, orgId);
  if (!connection || connection.platform !== 'slack') return 'not_found';
  const token = storedSlackToken(connection.meta);
  const keptForOthers = token !== undefined && (await sharedWithOthers(connectionId, connection.meta));
  const result = await disconnectConnection(db, orgId, 'slack', connectionId);
  if (result === 'not_found') return 'not_found';
  if (keptForOthers) return { tokenRevoked: false, keptForOthers };
  return { tokenRevoked: token === undefined || (token !== '' && (await revokeSlackToken(token))) };
}
