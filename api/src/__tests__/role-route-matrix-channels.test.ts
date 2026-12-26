/**
 * The role-by-route matrix for the channel routes: each route is called by a person who is not
 * in the Space, a Viewer, a Drafter, an Operator and the Space Admin. Requires a live DATABASE_URL.
 */
import { eq, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channels, channelSpaceAssignments, platformConnections } from '../db/index.js';
import { roleMatrix } from './helpers/role-matrix.js';

let connectionId = '';

async function newChannel(org: { orgId: string; userId: string }, ...spaceIds: string[]): Promise<string> {
  const db = getDb();
  const name = `c${Math.random().toString(36).slice(2, 10)}`;
  const [row] = await db
    .insert(channels)
    .values({ orgId: org.orgId, platformConnectionId: connectionId, platform: 'slack', externalId: name, name })
    .returning({ id: channels.id });
  const id = row?.id ?? '';
  for (const spaceId of spaceIds) {
    await db.insert(channelSpaceAssignments).values({ channelId: id, spaceId, assignedBy: org.userId });
  }
  return id;
}

roleMatrix({
  label: 'role-matrix-channels',
  title: 'role and route matrix: channels',
  setup: async (org) => {
    const [conn] = await getDb()
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform: 'slack', name: 'Workspace', status: 'active', meta: {} })
      .returning({ id: platformConnections.id });
    connectionId = conn?.id ?? '';
  },
  cleanup: async (org) => {
    const db = getDb();
    const rows = await db.select({ id: channels.id }).from(channels).where(eq(channels.orgId, org.orgId));
    const ids = rows.map((r) => r.id);
    if (ids.length > 0) await db.delete(channelSpaceAssignments).where(inArray(channelSpaceAssignments.channelId, ids));
    await db.delete(channels).where(eq(channels.orgId, org.orgId));
    await db.delete(platformConnections).where(eq(platformConnections.orgId, org.orgId));
  },
  fill: (m) => {
    const placed = () => newChannel(m.owner, m.spaceA);
    const loose = () => newChannel(m.owner);
    const shared = () => newChannel(m.owner, m.spaceA, m.spaceB);

    m.add('PATCH /channels/:id', 'operator', true, async () => ({
      method: 'PATCH',
      path: `/api/channels/${await placed()}`,
      body: { name: 'Renamed' },
    }));
    m.add('DELETE /channels/:id', 'operator', true, async () => ({
      method: 'DELETE',
      path: `/api/channels/${await placed()}`,
    }));
    m.add('DELETE /channels/:id (in two Spaces)', 'admin', true, async () => ({
      method: 'DELETE',
      path: `/api/channels/${await shared()}`,
    }));
    m.add('DELETE /channels/:id (in no Space)', 'operator', true, async () => ({
      method: 'DELETE',
      path: `/api/channels/${await loose()}`,
    }));
    m.add('GET /channels/:id/onboarding-kit (in no Space)', 'operator', true, async () => ({
      method: 'GET',
      path: `/api/channels/${await loose()}/onboarding-kit`,
    }));
    m.add('POST /channels/:id/reset-circuit', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/channels/${await placed()}/reset-circuit`,
    }));
    m.add('POST /channels/:id/assign', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/channels/${await loose()}/assign`,
      body: { spaceId: m.spaceA },
    }));
    m.add('POST /channels/:id/spaces', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/channels/${await loose()}/spaces`,
      body: { spaceId: m.spaceA },
    }));
    m.add('DELETE /channels/:id/spaces/:spaceId', 'operator', true, async () => ({
      method: 'DELETE',
      path: `/api/channels/${await placed()}/spaces/${m.spaceA}`,
    }));
    m.add('PUT /channels/:id/audiences', 'operator', true, async () => ({
      method: 'PUT',
      path: `/api/channels/${await placed()}/audiences`,
      body: { audienceIds: [], spaceId: m.spaceA },
    }));
    m.add('PATCH /channels/monitor', 'operator', true, async () => ({
      method: 'PATCH',
      path: '/api/channels/monitor',
      body: { platform: 'slack', spaceId: m.spaceA, monitor: true },
    }));
    m.add('GET /channels?spaceId', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/channels?spaceId=${m.spaceA}`,
    }));
    m.add('GET /channels/health-summary?spaceId', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/channels/health-summary?spaceId=${m.spaceA}`,
    }));
    m.add('GET /channels/:id/onboarding-kit', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/channels/${await placed()}/onboarding-kit`,
    }));
    m.add('GET /channels/:id/effectiveness', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/channels/${await placed()}/effectiveness`,
    }));
  },
});
