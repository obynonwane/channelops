import { Hono } from 'hono';
import { createHash } from 'node:crypto';
import { eq, desc, and } from 'drizzle-orm';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { orgContext } from '../middleware/org-context.js';
import { getDb } from '../database.js';
import { orgs, announcements, messageArchive } from '../db/index.js';
import type { HonoEnv } from '../hono-types.js';

export const archiveRoute = new Hono<HonoEnv>();

archiveRoute.use(orgContext);

// GET /api/archive/settings — get org archive config
archiveRoute.get('/settings', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!org) return c.json({ error: 'Org not found' }, 404);

  return c.json({
    enabled: org.archiveEnabled,
    retentionYears: org.archiveRetentionYears ?? 7,
    s3Bucket: org.archiveS3Bucket ?? null,
    s3Prefix: org.archiveS3Prefix ?? null,
  });
});

const archiveSettingsPatchSchema = z.object({
  enabled: z.boolean().optional(),
  retentionYears: z.number().int().min(1).max(10).optional(),
  s3Bucket: z.string().max(255).nullable().optional(),
  s3Prefix: z.string().max(255).nullable().optional(),
});

// PATCH /api/archive/settings — update archive config (Scale+ only)
archiveRoute.patch('/settings', zValidator('json', archiveSettingsPatchSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!org) return c.json({ error: 'Org not found' }, 404);

  const plan = (org.plan ?? 'starter') as string;
  if (!['scale', 'enterprise'].includes(plan)) {
    return c.json({ error: 'Message archive is available on Scale and Enterprise plans.' }, 403);
  }

  await db
    .update(orgs)
    .set({
      ...(body.enabled !== undefined && { archiveEnabled: body.enabled }),
      ...(body.retentionYears !== undefined && { archiveRetentionYears: body.retentionYears }),
      ...('s3Bucket' in body && { archiveS3Bucket: body.s3Bucket ?? null }),
      ...('s3Prefix' in body && { archiveS3Prefix: body.s3Prefix ?? null }),
    })
    .where(eq(orgs.id, orgId));

  return c.json({ ok: true });
});

// GET /api/archive — list archived messages
archiveRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const limit = Math.min(parseInt(c.req.query('limit') ?? '50'), 200);
  const offset = parseInt(c.req.query('offset') ?? '0');
  const db = getDb();

  const rows = await db
    .select()
    .from(messageArchive)
    .where(eq(messageArchive.orgId, orgId))
    .orderBy(desc(messageArchive.archivedAt))
    .limit(limit)
    .offset(offset);

  return c.json({ archive: rows, limit, offset });
});

// GET /api/archive/:announcementId — get specific archive entry
archiveRoute.get('/:announcementId', async (c) => {
  const orgId = c.get('orgId');
  const announcementId = c.req.param('announcementId');
  const db = getDb();

  const row = await db
    .select()
    .from(messageArchive)
    .where(and(eq(messageArchive.orgId, orgId), eq(messageArchive.announcementId, announcementId)))
    .limit(1)
    .then((r) => r[0] ?? null);

  if (!row) return c.json({ error: 'Not found' }, 404);
  return c.json({ entry: row });
});

// Internal helper — called by worker after announcement is sent
export async function archiveAnnouncement(orgId: string, announcementId: string): Promise<void> {
  const db = getDb();
  const org = await db.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
  if (!org?.archiveEnabled) return;

  const ann = await db.query.announcements.findFirst({ where: eq(announcements.id, announcementId) });
  if (!ann) return;

  const payload = {
    id: ann.id,
    orgId: ann.orgId,
    spaceId: ann.spaceId,
    title: ann.title,
    source: ann.source,
    status: ann.status,
    sendAt: ann.sendAt,
    createdAt: ann.createdAt,
    archivedAt: new Date().toISOString(),
  };
  const tamperHash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');

  await db.insert(messageArchive).values({
    orgId,
    announcementId,
    payload,
    tamperHash,
    s3Key: null,
  });
}
