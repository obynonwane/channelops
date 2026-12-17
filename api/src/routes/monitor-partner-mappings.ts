/**
 * Endpoint monitor partner mappings CRUD (§11.9).
 * Maps JSON array field values in a monitor's response to partner entities,
 * enabling per-partner alert routing when a monitor returns a list of services.
 */

import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import {
  deleteMonitorMapping,
  getEndpointMonitor,
  listMonitorMappings,
  updateMonitorMapping,
  upsertMonitorMapping,
} from '../repositories/endpoint-monitor-mappings.js';
import { getPartner } from '../repositories/partners.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const monitorPartnerMappingsRoute = new Hono<HonoEnv>();
monitorPartnerMappingsRoute.use(orgContext);

const mappingSchema = z.object({
  arrayPath: z.string().min(1).max(200),
  idField: z.string().min(1).max(100),
  fieldValue: z.string().min(1).max(500),
  partnerId: z.string().uuid(),
});

// GET /api/monitors/:monitorId/partner-mappings
monitorPartnerMappingsRoute.get('/:monitorId/partner-mappings', async (c) => {
  const orgId = c.get('orgId') as string;
  const monitorId = c.req.param('monitorId');
  const db = getDb();

  const monitor = await getEndpointMonitor(db, orgId, monitorId);
  if (!monitor) return c.json({ error: 'Monitor not found' }, 404);

  const mappings = await listMonitorMappings(db, monitorId);

  return c.json({ mappings });
});

// POST /api/monitors/:monitorId/partner-mappings
monitorPartnerMappingsRoute.post('/:monitorId/partner-mappings', zValidator('json', mappingSchema), async (c) => {
  const orgId = c.get('orgId') as string;
  const monitorId = c.req.param('monitorId');
  const body = c.req.valid('json');
  const db = getDb();

  const monitor = await getEndpointMonitor(db, orgId, monitorId);
  if (!monitor) return c.json({ error: 'Monitor not found' }, 404);

  if (!(await getPartner(db, orgId, body.partnerId))) return c.json({ error: 'Partner not found' }, 404);

  const mapping = await upsertMonitorMapping(db, monitorId, body);

  return c.json({ mapping }, 201);
});

// PATCH /api/monitors/:monitorId/partner-mappings/:mId
monitorPartnerMappingsRoute.patch(
  '/:monitorId/partner-mappings/:mId',
  zValidator('json', mappingSchema.partial()),
  async (c) => {
    const orgId = c.get('orgId') as string;
    const { monitorId, mId } = c.req.param();
    const body = c.req.valid('json');
    const db = getDb();

    const monitor = await getEndpointMonitor(db, orgId, monitorId);
    if (!monitor) return c.json({ error: 'Monitor not found' }, 404);

    if (body.partnerId && !(await getPartner(db, orgId, body.partnerId))) {
      return c.json({ error: 'Partner not found' }, 404);
    }

    const updated = await updateMonitorMapping(db, monitorId, mId, body);
    if (!updated) return c.json({ error: 'Mapping not found' }, 404);
    return c.json({ mapping: updated });
  },
);

// DELETE /api/monitors/:monitorId/partner-mappings/:mId
monitorPartnerMappingsRoute.delete('/:monitorId/partner-mappings/:mId', async (c) => {
  const orgId = c.get('orgId') as string;
  const { monitorId, mId } = c.req.param();
  const db = getDb();

  const monitor = await getEndpointMonitor(db, orgId, monitorId);
  if (!monitor) return c.json({ error: 'Monitor not found' }, 404);

  const deleted = await deleteMonitorMapping(db, monitorId, mId);
  if (!deleted) return c.json({ error: 'Mapping not found' }, 404);
  return c.json({ deleted: true });
});
