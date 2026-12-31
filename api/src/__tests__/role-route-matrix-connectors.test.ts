/**
 * The role-by-route matrix for the connector routes: each route is called by a person who is not in the Space, a
 * Viewer, a Drafter, an Operator and the Space Admin (the Org Owner). Connecting a platform is org-level, so those
 * routes need `admin`. Outbound HTTP is stubbed. Requires a live DATABASE_URL.
 */
import { vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channelHealth, channels, channelSpaceAssignments, platformConnections } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';
import { roleMatrix } from './helpers/role-matrix.js';

vi.stubGlobal(
  'fetch',
  vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 502 })),
);

const PLATFORMS = [
  'slack',
  'telegram',
  'discord',
  'email',
  'line',
  'viber',
  'whatsapp',
  'sms',
  'teams',
  'mattermost',
  'rocketchat',
];
const connections: Record<string, string> = {};

async function newConnection(orgId: string, platform: string): Promise<string> {
  const [row] = await getDb()
    .insert(platformConnections)
    .values({ orgId, platform, name: platform, status: 'active', meta: { token: 'x' } })
    .returning({ id: platformConnections.id });
  return row?.id ?? '';
}

async function newOwnSlackApp(orgId: string): Promise<string> {
  const [row] = await getDb()
    .insert(platformConnections)
    .values({
      orgId,
      platform: 'slack',
      name: 'Own app',
      status: 'pending',
      meta: { ownApp: true, clientId: 'c', clientSecret: encryptSecret('s'), signingSecret: encryptSecret('s') },
    })
    .returning({ id: platformConnections.id });
  return row?.id ?? '';
}

async function newTelegramChannel(org: { orgId: string; userId: string }, ...spaceIds: string[]): Promise<string> {
  const name = `t${Math.random().toString(36).slice(2, 10)}`;
  const [row] = await getDb()
    .insert(channels)
    .values({
      orgId: org.orgId,
      platformConnectionId: connections['telegram']!,
      platform: 'telegram',
      externalId: name,
      name,
    })
    .returning({ id: channels.id });
  const id = row?.id ?? '';
  for (const spaceId of spaceIds) {
    await getDb().insert(channelSpaceAssignments).values({ channelId: id, spaceId, assignedBy: org.userId });
  }
  return id;
}

roleMatrix({
  label: 'role-matrix-connectors',
  title: 'role and route matrix: connectors',
  setup: async (org) => {
    for (const platform of PLATFORMS) {
      const [row] = await getDb()
        .insert(platformConnections)
        .values({ orgId: org.orgId, platform, name: platform, status: 'active', meta: { token: 'x' } })
        .returning({ id: platformConnections.id });
      connections[platform] = row?.id ?? '';
    }
  },
  cleanup: async (org) => {
    const db = getDb();
    const rows = await db.select({ id: channels.id }).from(channels).where(eq(channels.orgId, org.orgId));
    const ids = rows.map((r) => r.id);
    if (ids.length > 0) {
      await db.delete(channelHealth).where(inArray(channelHealth.channelId, ids));
      await db.delete(channelSpaceAssignments).where(inArray(channelSpaceAssignments.channelId, ids));
    }
    await db.delete(channels).where(eq(channels.orgId, org.orgId));
    await db.delete(platformConnections).where(eq(platformConnections.orgId, org.orgId));
  },
  fill: (m) => {
    const audience = () => ({ audiences: ['Matrix'], spaceId: m.spaceA });
    for (const platform of PLATFORMS) {
      const base = `/api/connectors/${platform}`;
      m.add(`POST ${platform}/connect`, 'admin', false, async () => ({
        method: 'POST',
        path: `${base}/connect`,
        body: {},
      }));
      m.add(`DELETE ${platform}/connections/:id`, 'admin', false, async () => ({
        method: 'DELETE',
        path: `${base}/connections/${await newConnection(m.owner.orgId, platform)}`,
      }));
    }
    m.add('GET slack/apps/:id/setup', 'admin', false, async () => ({
      method: 'GET',
      path: `/api/connectors/slack/apps/${await newOwnSlackApp(m.owner.orgId)}/setup`,
    }));
    m.add('POST google-chat/admin-approval', 'admin', false, async () => ({
      method: 'POST',
      path: '/api/connectors/google-chat/admin-approval',
      body: { adminEmail: 'it@example.com', orgName: 'Org' },
    }));
    m.add('POST teams/admin-approval', 'admin', false, async () => ({
      method: 'POST',
      path: '/api/connectors/teams/admin-approval',
      body: { adminEmail: 'it@example.com', orgName: 'Org' },
    }));
    m.add('PATCH telegram/branding', 'admin', false, async () => ({
      method: 'PATCH',
      path: '/api/connectors/telegram/branding',
      body: { displayName: 'Bot', aboutText: 'About' },
    }));
    m.add('DELETE telegram/channels/:id', 'operator', true, async () => ({
      method: 'DELETE',
      path: `/api/connectors/telegram/channels/${await newTelegramChannel(m.owner)}`,
    }));
    m.add('DELETE telegram/channels/:id (in two Spaces)', 'admin', false, async () => ({
      method: 'DELETE',
      path: `/api/connectors/telegram/channels/${await newTelegramChannel(m.owner, m.spaceA, m.spaceB)}`,
    }));
    m.add('DELETE telegram/channels/:id (in another Space)', 'admin', false, async () => ({
      method: 'DELETE',
      path: `/api/connectors/telegram/channels/${await newTelegramChannel(m.owner, m.spaceB)}`,
    }));
    for (const path of ['google-chat/oauth/start', 'teams/oauth/start', 'teams/admin-consent-url']) {
      m.add(`GET ${path}`, 'admin', false, async () => ({ method: 'GET', path: `/api/connectors/${path}` }));
    }
    m.add('POST telegram/invite', 'operator', false, async () => ({
      method: 'POST',
      path: '/api/connectors/telegram/invite',
      body: audience(),
    }));
    m.add('POST telegram/channels', 'operator', false, async () => ({
      method: 'POST',
      path: '/api/connectors/telegram/channels',
      body: { chatId: '-100', chatName: 'Chat', ...audience() },
    }));
    m.add('POST slack/connections/:id/sync', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/connectors/slack/connections/${connections['slack']}/sync`,
    }));
    m.add('GET slack/connections/:id/channels', 'operator', false, async () => ({
      method: 'GET',
      path: `/api/connectors/slack/connections/${connections['slack']}/channels`,
    }));
    m.add('POST slack/connections/:id/channels', 'operator', false, async () => ({
      method: 'POST',
      path: `/api/connectors/slack/connections/${connections['slack']}/channels`,
      body: { channelIds: ['C1'], ...audience() },
    }));
    m.add('POST discord/connections/:id/sync', 'operator', false, async () => ({
      method: 'POST',
      path: `/api/connectors/discord/connections/${connections['discord']}/sync`,
      body: audience(),
    }));
    m.add('POST discord/own-bot/check', 'admin', true, async () => ({
      method: 'POST',
      path: '/api/connectors/discord/own-bot/check',
      body: { token: 'x'.repeat(30) },
    }));
    m.add('POST discord/own-bot/connect', 'admin', true, async () => ({
      method: 'POST',
      path: '/api/connectors/discord/own-bot/connect',
      body: { token: 'x'.repeat(30), guildId: 'g1' },
    }));
    m.add('GET discord/connections/:id/channels', 'operator', false, async () => ({
      method: 'GET',
      path: `/api/connectors/discord/connections/${connections['discord']}/channels`,
    }));
    m.add('GET discord/connections/:id/webhook', 'admin', false, async () => ({
      method: 'GET',
      path: `/api/connectors/discord/connections/${connections['discord']}/webhook`,
    }));
    m.add('POST email/connections/:id/verify', 'admin', false, async () => ({
      method: 'POST',
      path: `/api/connectors/email/connections/${connections['email']}/verify`,
    }));
    m.add('GET email/connections/:id/dns', 'admin', false, async () => ({
      method: 'GET',
      path: `/api/connectors/email/connections/${connections['email']}/dns`,
    }));
  },
});
