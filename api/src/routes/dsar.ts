import { Hono } from 'hono';
import { z } from 'zod';
import { eq, and, desc, sql } from 'drizzle-orm';
import { orgContext } from '../middleware/org-context.js';
import { getDb } from '../database.js';
import { dsarRequests, users, partners } from '../db/index.js';
import type { HonoEnv } from '../hono-types.js';

export const dsarRoute = new Hono<HonoEnv>();

dsarRoute.use(orgContext);

// GET /api/dsar — list DSAR requests for this org
dsarRoute.get('/', async (c) => {
  const { orgId } = c.var;
  const db = getDb();
  try {
    const rows = await db
      .select()
      .from(dsarRequests)
      .where(eq(dsarRequests.orgId, orgId))
      .orderBy(desc(dsarRequests.createdAt))
      .limit(50);
    return c.json({ data: rows });
  } catch {
    return c.json({ error: 'Failed to load requests' }, 500);
  }
});

// POST /api/dsar/export — initiate a data export for a subject email
dsarRoute.post('/export', async (c) => {
  const { orgId, userId, orgRole } = c.var;
  if (orgRole !== 'org_owner' && orgRole !== 'org_admin') {
    return c.json({ error: 'Only org owners and admins can submit DSAR requests' }, 403);
  }
  const body = await c.req.json<unknown>();
  const schema = z.object({ subjectEmail: z.string().email() });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  const { subjectEmail } = parsed.data;
  const db = getDb();
  try {
    const [req] = await db
      .insert(dsarRequests)
      .values({
        orgId,
        requestedBy: userId,
        subjectEmail,
        requestType: 'export',
        status: 'pending',
      })
      .returning();
    // In production this would enqueue a BullMQ job; for now we process inline
    // and collect a JSON summary the operator can download.
    const data = await collectSubjectData(db, orgId, subjectEmail);
    const json = JSON.stringify(data, null, 2);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    // Store inline as a data URL (small orgs); large orgs would upload to R2
    const downloadUrl = `data:application/json;charset=utf-8,${encodeURIComponent(json)}`;
    await db
      .update(dsarRequests)
      .set({
        status: 'completed',
        downloadUrl,
        expiresAt,
        completedAt: new Date(),
      })
      .where(eq(dsarRequests.id, req!.id));
    return c.json({ requestId: req!.id, estimatedMinutes: 0, ready: true }, 201);
  } catch (e) {
    return c.json({ error: 'Failed to process export request' }, 500);
  }
});

// POST /api/dsar/delete — anonymize all PII for a subject email
dsarRoute.post('/delete', async (c) => {
  const { orgId, userId, orgRole } = c.var;
  if (orgRole !== 'org_owner' && orgRole !== 'org_admin') {
    return c.json({ error: 'Only org owners and admins can submit DSAR deletion requests' }, 403);
  }
  const body = await c.req.json<unknown>();
  const schema = z.object({
    subjectEmail: z.string().email(),
    reason: z.string().min(1),
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' }, 400);
  const { subjectEmail, reason } = parsed.data;
  const db = getDb();
  try {
    const [req] = await db
      .insert(dsarRequests)
      .values({
        orgId,
        requestedBy: userId,
        subjectEmail,
        requestType: 'delete',
        status: 'processing',
      })
      .returning();
    // Anonymize user record (if they are a user in this org)
    await db
      .update(users)
      .set({
        name: '[deleted]',
        email: `deleted+${req!.id}@erased.channelops.io`,
      })
      .where(and(eq(users.email, subjectEmail), eq(users.orgId, orgId)));
    // Anonymize partner records where meta.contactEmail matches (stored in JSONB)
    const partnerRows = await db
      .select({ id: partners.id })
      .from(partners)
      .where(and(eq(partners.orgId, orgId), sql`meta->>'contactEmail' = ${subjectEmail}`));
    for (const p of partnerRows) {
      await db
        .update(partners)
        .set({
          name: '[deleted]',
          meta: sql`meta - 'contactEmail'`,
        })
        .where(eq(partners.id, p.id));
    }
    await db
      .update(dsarRequests)
      .set({
        status: 'completed',
        completedAt: new Date(),
      })
      .where(eq(dsarRequests.id, req!.id));
    return c.json({ requestId: req!.id, completed: true }, 201);
  } catch {
    return c.json({ error: 'Failed to process deletion request' }, 500);
  }
});

// GET /api/dsar/:id/download — redirect to download URL
dsarRoute.get('/:id/download', async (c) => {
  const { orgId } = c.var;
  const { id } = c.req.param();
  const db = getDb();
  try {
    const row = await db.query.dsarRequests.findFirst({
      where: and(eq(dsarRequests.id, id), eq(dsarRequests.orgId, orgId)),
    });
    if (!row) return c.json({ error: 'Request not found' }, 404);
    if (row.status !== 'completed' || !row.downloadUrl) {
      return c.json({ error: 'Export not ready yet' }, 409);
    }
    if (row.expiresAt && row.expiresAt < new Date()) {
      return c.json({ error: 'Download link has expired — submit a new export request' }, 410);
    }
    return c.redirect(row.downloadUrl);
  } catch {
    return c.json({ error: 'Internal error' }, 500);
  }
});

async function collectSubjectData(db: ReturnType<typeof getDb>, orgId: string, email: string) {
  const userRows = await db
    .select()
    .from(users)
    .where(and(eq(users.email, email), eq(users.orgId, orgId)));
  const partnerRows = await db
    .select()
    .from(partners)
    .where(and(eq(partners.orgId, orgId), sql`meta->>'contactEmail' = ${email}`));
  return {
    exportedAt: new Date().toISOString(),
    subjectEmail: email,
    orgId,
    userAccounts: userRows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.orgRole,
      createdAt: u.createdAt,
    })),
    partnerRecords: partnerRows.map((p) => ({
      id: p.id,
      name: p.name,
      contactEmail: (p.meta as Record<string, unknown> | null)?.['contactEmail'] ?? null,
    })),
    note: 'Delivery logs and announcement records belong to your organisation and are retained per your audit log policy.',
  };
}
