import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import { channels, channelSpaceAssignments } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { checkChannelLimit } from '../middleware/plan-limits.js';
import {
  getChannelsByOrg,
  getChannelsBySpace,
  assignChannelToSpace,
} from '../repositories/channels.js';
import type { HonoEnv } from '../hono-types.js';

export const channelsRoute = new Hono<HonoEnv>();

channelsRoute.use(orgContext);

// List all channels in the org (optionally filtered by space).
channelsRoute.get('/', async c => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.query() as { spaceId?: string };
  const db = getDb();

  const rows = spaceId
    ? await getChannelsBySpace(db, spaceId, orgId)
    : await getChannelsByOrg(db, orgId);

  return c.json({ channels: rows });
});

const assignSchema = z.object({
  spaceId: z.string().uuid(),
  isPrimary: z.boolean().default(true),
});

// Assign a channel to a space (counts against channel cap).
channelsRoute.post('/:channelId/assign', zValidator('json', assignSchema), async c => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const channelId = c.req.param('channelId');
  const { spaceId, isPrimary } = c.req.valid('json');
  const db = getDb();

  try {
    await checkChannelLimit(db, orgId);
  } catch (err) {
    return c.json({ error: String(err) }, 402);
  }

  const assignment = await assignChannelToSpace(
    db,
    channelId,
    spaceId,
    userId,
    isPrimary
  );
  return c.json({ assignment }, 201);
});

const patchChannelSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  env: z.enum(['live', 'test']).optional(),
  monitor: z.boolean().optional(),
  sendOnly: z.boolean().optional(),
  noiseThreshold: z.enum(['strict', 'balanced', 'permissive']).optional(),
  partnerId: z.string().uuid().nullable().optional(),
});

// Update channel settings.
channelsRoute.patch('/:channelId', zValidator('json', patchChannelSchema), async c => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('channelId');
  const body = c.req.valid('json');
  const db = getDb();

  const existing = await db.query.channels.findFirst({
    where: and(eq(channels.id, channelId), eq(channels.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Channel not found' }, 404);

  const [updated] = await db
    .update(channels)
    .set({
      ...(body.name !== undefined && { name: body.name }),
      ...(body.env !== undefined && { env: body.env }),
      ...(body.monitor !== undefined && { monitor: body.monitor }),
      ...(body.sendOnly !== undefined && { sendOnly: body.sendOnly }),
      ...(body.noiseThreshold !== undefined && { noiseThreshold: body.noiseThreshold }),
      ...(body.partnerId !== undefined && { partnerId: body.partnerId }),
    })
    .where(and(eq(channels.id, channelId), eq(channels.orgId, orgId)))
    .returning();

  return c.json({ channel: updated });
});

// Delete a channel.
channelsRoute.delete('/:channelId', async c => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('channelId');
  const db = getDb();

  const existing = await db.query.channels.findFirst({
    where: and(eq(channels.id, channelId), eq(channels.orgId, orgId)),
  });
  if (!existing) return c.json({ error: 'Channel not found' }, 404);

  await db.delete(channels).where(and(eq(channels.id, channelId), eq(channels.orgId, orgId)));
  return c.json({ deleted: true });
});

// ── Channel-space assignment ──────────────────────────────────────────────────

const channelSpaceSchema = z.object({
  spaceId: z.string().uuid(),
  isPrimary: z.boolean().default(false),
  shareMode: z.enum(['send_enabled', 'view_only']).optional(),
});

// POST /channels/:id/spaces — assign channel to an additional space
channelsRoute.post('/:channelId/spaces', zValidator('json', channelSpaceSchema), async c => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const channelId = c.req.param('channelId');
  const { spaceId, isPrimary, shareMode } = c.req.valid('json');
  const db = getDb();

  const channel = await db.query.channels.findFirst({
    where: and(eq(channels.id, channelId), eq(channels.orgId, orgId)),
  });
  if (!channel) return c.json({ error: 'Channel not found' }, 404);

  const existing = await db.query.channelSpaceAssignments.findFirst({
    where: and(
      eq(channelSpaceAssignments.channelId, channelId),
      eq(channelSpaceAssignments.spaceId, spaceId),
    ),
  });
  if (existing) return c.json({ error: 'Channel already assigned to this space' }, 409);

  const [assignment] = await db.insert(channelSpaceAssignments).values({
    channelId,
    spaceId,
    isPrimary,
    ...(shareMode !== undefined && { shareMode }),
    assignedBy: userId,
  }).returning();

  return c.json({ assignment }, 201);
});

// DELETE /channels/:id/spaces/:spaceId — remove assignment
channelsRoute.delete('/:channelId/spaces/:spaceId', async c => {
  const orgId = c.get('orgId');
  const channelId = c.req.param('channelId');
  const spaceId = c.req.param('spaceId');
  const db = getDb();

  const channel = await db.query.channels.findFirst({
    where: and(eq(channels.id, channelId), eq(channels.orgId, orgId)),
  });
  if (!channel) return c.json({ error: 'Channel not found' }, 404);

  const existing = await db.query.channelSpaceAssignments.findFirst({
    where: and(
      eq(channelSpaceAssignments.channelId, channelId),
      eq(channelSpaceAssignments.spaceId, spaceId),
    ),
  });
  if (!existing) return c.json({ error: 'Assignment not found' }, 404);

  await db
    .delete(channelSpaceAssignments)
    .where(and(
      eq(channelSpaceAssignments.channelId, channelId),
      eq(channelSpaceAssignments.spaceId, spaceId),
    ));

  return c.json({ deleted: true });
});
