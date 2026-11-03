import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, desc } from 'drizzle-orm';
import { getDb } from '../database.js';
import { scheduledReports } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const scheduledReportsRoute = new Hono<HonoEnv>();
scheduledReportsRoute.use(orgContext);

function nextSendAt(frequency: 'weekly' | 'monthly'): Date {
  const now = new Date();
  if (frequency === 'weekly') {
    // Next Monday at 08:00 UTC
    const d = new Date(now);
    const day = d.getUTCDay(); // 0=Sun
    const daysUntilMonday = day === 0 ? 1 : 8 - day;
    d.setUTCDate(d.getUTCDate() + daysUntilMonday);
    d.setUTCHours(8, 0, 0, 0);
    return d;
  }
  // Monthly: 1st of next month at 08:00 UTC
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 8, 0, 0, 0));
  return d;
}

const createSchema = z.object({
  name: z.string().min(1).max(100),
  frequency: z.enum(['weekly', 'monthly']),
  format: z.enum(['csv', 'pdf']).default('csv'),
  recipientEmails: z.array(z.string().email()).min(1).max(20),
  spaceId: z.string().uuid().optional(),
});

const patchSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  frequency: z.enum(['weekly', 'monthly']).optional(),
  recipientEmails: z.array(z.string().email()).min(1).max(20).optional(),
  active: z.boolean().optional(),
});

scheduledReportsRoute.get('/', zValidator('query', z.object({ spaceId: z.string().uuid().optional() })), async c => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.valid('query');
  const db = getDb();
  try {
    const rows = await db
      .select()
      .from(scheduledReports)
      .where(and(
        eq(scheduledReports.orgId, orgId),
        ...(spaceId ? [eq(scheduledReports.spaceId, spaceId)] : []),
      ))
      .orderBy(desc(scheduledReports.createdAt));
    return c.json({ reports: rows });
  } catch {
    return c.json({ error: 'Failed to load scheduled reports' }, 500);
  }
});

scheduledReportsRoute.post('/', zValidator('json', createSchema), async c => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();
  try {
    const [row] = await db
      .insert(scheduledReports)
      .values({
        orgId,
        spaceId: body.spaceId ?? null,
        name: body.name,
        frequency: body.frequency,
        format: body.format,
        recipientEmails: body.recipientEmails,
        nextSendAt: nextSendAt(body.frequency),
      })
      .returning();
    return c.json({ report: row }, 201);
  } catch {
    return c.json({ error: 'Failed to create scheduled report' }, 500);
  }
});

scheduledReportsRoute.patch('/:id', zValidator('json', patchSchema), async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  try {
    const existing = await db.query.scheduledReports.findFirst({
      where: and(eq(scheduledReports.id, id), eq(scheduledReports.orgId, orgId)),
    });
    if (!existing) return c.json({ error: 'Report not found' }, 404);

    const updates: Partial<typeof existing> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.recipientEmails !== undefined) updates.recipientEmails = body.recipientEmails;
    if (body.active !== undefined) updates.active = body.active;
    if (body.frequency !== undefined) {
      updates.frequency = body.frequency;
      updates.nextSendAt = nextSendAt(body.frequency);
    }

    const [updated] = await db
      .update(scheduledReports)
      .set(updates)
      .where(and(eq(scheduledReports.id, id), eq(scheduledReports.orgId, orgId)))
      .returning();
    return c.json({ report: updated });
  } catch {
    return c.json({ error: 'Failed to update report' }, 500);
  }
});

scheduledReportsRoute.delete('/:id', async c => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();
  try {
    const existing = await db.query.scheduledReports.findFirst({
      where: and(eq(scheduledReports.id, id), eq(scheduledReports.orgId, orgId)),
    });
    if (!existing) return c.json({ error: 'Report not found' }, 404);

    await db
      .delete(scheduledReports)
      .where(and(eq(scheduledReports.id, id), eq(scheduledReports.orgId, orgId)));
    return new Response(null, { status: 204 });
  } catch {
    return c.json({ error: 'Failed to delete report' }, 500);
  }
});
