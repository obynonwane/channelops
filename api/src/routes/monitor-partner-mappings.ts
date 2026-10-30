/**
 * Endpoint monitor partner mappings CRUD (§11.9).
 * Maps JSON array field values in a monitor's response to partner entities,
 * enabling per-partner alert routing when a monitor returns a list of services.
 */

import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import { endpointMonitorPartnerMappings, endpointMonitors } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const monitorPartnerMappingsRoute = new Hono<HonoEnv>();
monitorPartnerMappingsRoute.use(orgContext);

const mappingSchema = z.object({
  arrayPath:  z.string().min(1).max(200),
  idField:    z.string().min(1).max(100),
  fieldValue: z.string().min(1).max(500),
  partnerId:  z.string().uuid(),
});

// GET /api/monitors/:monitorId/partner-mappings
monitorPartnerMappingsRoute.get('/:monitorId/partner-mappings', async c => {
  const orgId = c.get('orgId') as string;
  const monitorId = c.req.param('monitorId');
  const db = getDb();

  const monitor = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, monitorId), eq(endpointMonitors.orgId, orgId)),
  });
  if (!monitor) return c.json({ error: 'Monitor not found' }, 404);

  const mappings = await db
    .select()
    .from(endpointMonitorPartnerMappings)
    .where(eq(endpointMonitorPartnerMappings.monitorId, monitorId));

  return c.json({ mappings });
});

// POST /api/monitors/:monitorId/partner-mappings
monitorPartnerMappingsRoute.post('/:monitorId/partner-mappings', zValidator('json', mappingSchema), async c => {
  const orgId = c.get('orgId') as string;
  const monitorId = c.req.param('monitorId');
  const body = c.req.valid('json');
  const db = getDb();

  const monitor = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, monitorId), eq(endpointMonitors.orgId, orgId)),
  });
  if (!monitor) return c.json({ error: 'Monitor not found' }, 404);

  const [mapping] = await db
    .insert(endpointMonitorPartnerMappings)
    .values({ monitorId, ...body })
    .onConflictDoUpdate({
      target: [
        endpointMonitorPartnerMappings.monitorId,
        endpointMonitorPartnerMappings.arrayPath,
        endpointMonitorPartnerMappings.idField,
        endpointMonitorPartnerMappings.fieldValue,
      ],
      set: { partnerId: body.partnerId },
    })
    .returning();

  return c.json({ mapping }, 201);
});

// PATCH /api/monitors/:monitorId/partner-mappings/:mId
monitorPartnerMappingsRoute.patch(
  '/:monitorId/partner-mappings/:mId',
  zValidator('json', mappingSchema.partial()),
  async c => {
    const orgId = c.get('orgId') as string;
    const { monitorId, mId } = c.req.param();
    const body = c.req.valid('json');
    const db = getDb();

    const monitor = await db.query.endpointMonitors.findFirst({
      where: and(eq(endpointMonitors.id, monitorId), eq(endpointMonitors.orgId, orgId)),
    });
    if (!monitor) return c.json({ error: 'Monitor not found' }, 404);

    const updated = await db
      .update(endpointMonitorPartnerMappings)
      .set(body)
      .where(and(
        eq(endpointMonitorPartnerMappings.id, mId),
        eq(endpointMonitorPartnerMappings.monitorId, monitorId),
      ))
      .returning();

    if (updated.length === 0) return c.json({ error: 'Mapping not found' }, 404);
    return c.json({ mapping: updated[0] });
  }
);

// DELETE /api/monitors/:monitorId/partner-mappings/:mId
monitorPartnerMappingsRoute.delete('/:monitorId/partner-mappings/:mId', async c => {
  const orgId = c.get('orgId') as string;
  const { monitorId, mId } = c.req.param();
  const db = getDb();

  const monitor = await db.query.endpointMonitors.findFirst({
    where: and(eq(endpointMonitors.id, monitorId), eq(endpointMonitors.orgId, orgId)),
  });
  if (!monitor) return c.json({ error: 'Monitor not found' }, 404);

  const deleted = await db
    .delete(endpointMonitorPartnerMappings)
    .where(and(
      eq(endpointMonitorPartnerMappings.id, mId),
      eq(endpointMonitorPartnerMappings.monitorId, monitorId),
    ))
    .returning({ id: endpointMonitorPartnerMappings.id });

  if (deleted.length === 0) return c.json({ error: 'Mapping not found' }, 404);
  return c.json({ deleted: true });
});
