/**
 * Slack connector — OAuth install flow and channel discovery.
 * Actual message sending happens in the worker (apps/worker/src/senders/slack.ts).
 */

import { WebClient } from '@slack/web-api';
import { encryptSecret } from '../db/index.js';
import {
  createPlatformConnection,
  updatePlatformConnectionMeta,
} from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';

const SLACK_CLIENT_ID = process.env['SLACK_CLIENT_ID']!;
const SLACK_CLIENT_SECRET = process.env['SLACK_CLIENT_SECRET']!;
const SLACK_REDIRECT_URI = `${process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001'}/api/connectors/slack/callback`;

// Progressive scopes — Phase 1
const SCOPES = [
  'channels:read',
  'groups:read',
  'chat:write',
  'chat:write.public',
  'users:read',
].join(',');

export function buildSlackInstallUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: SLACK_CLIENT_ID,
    scope: SCOPES,
    redirect_uri: SLACK_REDIRECT_URI,
    state,
  });
  return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
}

export async function exchangeSlackCode(
  db: Db,
  code: string,
  orgId: string
): Promise<{ connectionId: string }> {
  const res = await fetch('https://slack.com/api/oauth.v2.access', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: SLACK_CLIENT_ID,
      client_secret: SLACK_CLIENT_SECRET,
      code,
      redirect_uri: SLACK_REDIRECT_URI,
    }),
  });

  const data = (await res.json()) as Record<string, unknown>;

  if (!data['ok']) {
    throw new Error(`Slack OAuth error: ${String(data['error'])}`);
  }

  const accessToken = String(data['access_token'] ?? '');
  const teamId = String((data['team'] as Record<string, unknown>)?.['id'] ?? '');
  const teamName = String((data['team'] as Record<string, unknown>)?.['name'] ?? '');
  const botUserId = String((data['bot_user_id'] ?? ''));

  const connection = await createPlatformConnection(db, {
    orgId,
    platform: 'slack',
    name: teamName,
    status: 'active',
    meta: {
      teamId,
      teamName,
      botUserId,
      // Token is encrypted at rest.
      token: encryptSecret(accessToken),
    },
  });

  return { connectionId: connection.id };
}

/** Fetch Slack channels and upsert them into our DB. */
export async function syncSlackChannels(
  db: Db,
  connectionId: string,
  orgId: string,
  encryptedToken: string
): Promise<{ imported: number }> {
  const { decryptSecret } = await import('../db/index.js');
  const token = decryptSecret(encryptedToken);
  const client = new WebClient(token);

  let cursor: string | undefined;
  let imported = 0;

  do {
    const response = await client.conversations.list({
      types: 'public_channel,private_channel',
      exclude_archived: true,
      limit: 200,
      ...(cursor && { cursor }),
    });

    for (const ch of response.channels ?? []) {
      if (!ch.id || !ch.name) continue;
      // Only import channels the bot has been added to (is_member = true)
      // or all discoverable channels and let the user pick.
      await upsertChannel(db, {
        orgId,
        platformConnectionId: connectionId,
        platform: 'slack',
        externalId: ch.id,
        name: ch.name,
        env: 'live',
      });
      imported++;
    }

    cursor = response.response_metadata?.next_cursor ?? undefined;
  } while (cursor);

  return { imported };
}
