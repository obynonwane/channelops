/**
 * Ack config routes (§19.8) — per-announcement acknowledgment settings,
 * per-partner actions, manual follow-up blast, and CSV export.
 */

import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, inArray } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  announcementAckConfigs,
  announcementAcks,
  announcements,
  partners,
} from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const ackConfigRoute = new Hono<HonoEnv>();
ackConfigRoute.use(orgContext);

const upsertSchema = z.object({
  intervalHours:  z.number().int().min(1).max(168).default(24),
  deadlineAt:     z.string().datetime(),
  maxReminders:   z.number().int().min(1).max(20).default(3),
  allowExtension: z.boolean().default(true),
});

// POST /api/announcements/:id/ack-config — create or update
ackConfigRoute.post('/:id/ack-config', zValidator('json', upsertSchema), async c => {
  const orgId = c.get('orgId') as string;
  const announcementId = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const ann = await db.query.announcements.findFirst({
    where: and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId)),
  });
  if (!ann) return c.json({ error: 'Announcement not found' }, 404);

  const [cfg] = await db
    .insert(announcementAckConfigs)
    .values({
      announcementId,
      orgId,
      intervalHours:  body.intervalHours,
      deadlineAt:     new Date(body.deadlineAt),
      maxReminders:   body.maxReminders,
      allowExtension: body.allowExtension,
      status: 'active',
    })
    .onConflictDoUpdate({
      target: announcementAckConfigs.announcementId,
      set: {
        intervalHours:  body.intervalHours,
        deadlineAt:     new Date(body.deadlineAt),
        maxReminders:   body.maxReminders,
        allowExtension: body.allowExtension,
        updatedAt:      new Date(),
      },
    })
    .returning();

  return c.json({ config: cfg }, 200);
});

// GET /api/announcements/:id/ack-config
ackConfigRoute.get('/:id/ack-config', async c => {
  const orgId = c.get('orgId') as string;
  const announcementId = c.req.param('id');
  const db = getDb();

  const cfg = await db.query.announcementAckConfigs.findFirst({
    where: and(
      eq(announcementAckConfigs.announcementId, announcementId),
      eq(announcementAckConfigs.orgId, orgId),
    ),
  });
  if (!cfg) return c.json({ error: 'Not found' }, 404);
  return c.json({ config: cfg });
});

// DELETE /api/announcements/:id/ack-config — end all reminders
ackConfigRoute.delete('/:id/ack-config', async c => {
  const orgId = c.get('orgId') as string;
  const announcementId = c.req.param('id');
  const db = getDb();

  const updated = await db
    .update(announcementAckConfigs)
    .set({ status: 'ended', updatedAt: new Date() })
    .where(and(
      eq(announcementAckConfigs.announcementId, announcementId),
      eq(announcementAckConfigs.orgId, orgId),
    ))
    .returning({ id: announcementAckConfigs.id });

  if (updated.length === 0) return c.json({ error: 'Not found' }, 404);
  return c.json({ ok: true, status: 'ended' });
});

const partnerActionSchema = z.object({
  action: z.enum(['mark_done', 'send_now', 'remove']),
});

// PATCH /api/announcements/:id/ack/:partnerId — per-partner actions
ackConfigRoute.patch('/:id/ack/:partnerId', zValidator('json', partnerActionSchema), async c => {
  const orgId = c.get('orgId') as string;
  const announcementId = c.req.param('id');
  const partnerId = c.req.param('partnerId');
  const { action } = c.req.valid('json');
  const db = getDb();

  const ack = await db.query.announcementAcks.findFirst({
    where: and(
      eq(announcementAcks.announcementId, announcementId),
      eq(announcementAcks.partnerId, partnerId),
    ),
  });
  if (!ack) return c.json({ error: 'Ack record not found' }, 404);

  if (action === 'mark_done') {
    await db.update(announcementAcks)
      .set({ status: 'acknowledged', acknowledgedAt: new Date(), platform: 'manual' })
      .where(eq(announcementAcks.id, ack.id));
    return c.json({ ok: true, status: 'acknowledged' });
  }

  if (action === 'remove') {
    await db.update(announcementAcks)
      .set({ status: 'removed' as string })
      .where(eq(announcementAcks.id, ack.id));
    return c.json({ ok: true, status: 'removed' });
  }

  if (action === 'send_now') {
    // Immediate nudge — enqueue a one-off ack reminder for this partner
    // The worker's ack-poll processor handles the actual send; we flag it
    // by setting nudgeCount to signal the worker to prioritise this partner.
    await db.update(announcementAcks)
      .set({ nudgeCount: (ack.nudgeCount ?? 0) + 1 })
      .where(eq(announcementAcks.id, ack.id));
    return c.json({ ok: true, queued: true });
  }

  return c.json({ error: 'Unknown action' }, 400);
});

// POST /api/announcements/:id/ack-followup — manual blast to all pending now
ackConfigRoute.post('/:id/ack-followup', async c => {
  const orgId = c.get('orgId') as string;
  const announcementId = c.req.param('id');
  const db = getDb();

  const cfg = await db.query.announcementAckConfigs.findFirst({
    where: and(
      eq(announcementAckConfigs.announcementId, announcementId),
      eq(announcementAckConfigs.orgId, orgId),
    ),
  });
  if (!cfg) return c.json({ error: 'No ack config found' }, 404);
  if (cfg.status === 'ended') return c.json({ error: 'Ack config is ended' }, 409);

  // Bump nudgeCount on all pending acks to signal the worker to send now
  const pending = await db
    .select({ id: announcementAcks.id, nudgeCount: announcementAcks.nudgeCount })
    .from(announcementAcks)
    .where(and(
      eq(announcementAcks.announcementId, announcementId),
      inArray(announcementAcks.status, ['pending', 'extended']),
    ));

  if (pending.length === 0) return c.json({ ok: true, sent: 0, message: 'No pending acknowledgments' });

  for (const ack of pending) {
    await db.update(announcementAcks)
      .set({ nudgeCount: (ack.nudgeCount ?? 0) + 1 })
      .where(eq(announcementAcks.id, ack.id));
  }

  return c.json({ ok: true, sent: pending.length });
});

// GET /api/announcements/:id/ack-export — CSV download
ackConfigRoute.get('/:id/ack-export', async c => {
  const orgId = c.get('orgId') as string;
  const announcementId = c.req.param('id');
  const db = getDb();

  const ann = await db.query.announcements.findFirst({
    where: and(eq(announcements.id, announcementId), eq(announcements.orgId, orgId)),
  });
  if (!ann) return c.json({ error: 'Not found' }, 404);

  const acks = await db
    .select({
      partnerId:     announcementAcks.partnerId,
      status:        announcementAcks.status,
      acknowledgedAt: announcementAcks.acknowledgedAt,
      platform:      announcementAcks.platform,
      nudgeCount:    announcementAcks.nudgeCount,
      createdAt:     announcementAcks.createdAt,
    })
    .from(announcementAcks)
    .where(eq(announcementAcks.announcementId, announcementId));

  // Load partner names
  const partnerIds = [...new Set(acks.map(a => a.partnerId).filter(Boolean))] as string[];
  const partnerRows = partnerIds.length > 0
    ? await db.select({ id: partners.id, name: partners.name }).from(partners).where(inArray(partners.id, partnerIds))
    : [];
  const partnerMap = Object.fromEntries(partnerRows.map(p => [p.id, p.name]));

  const headers = ['partner_id', 'partner_name', 'status', 'acknowledged_at', 'platform', 'nudge_count', 'created_at'];
  const rows = acks.map(a => [
    a.partnerId ?? '',
    partnerMap[a.partnerId ?? ''] ?? '',
    a.status,
    a.acknowledgedAt?.toISOString() ?? '',
    a.platform ?? '',
    String(a.nudgeCount ?? 0),
    a.createdAt.toISOString(),
  ]);

  const csv = [headers, ...rows]
    .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  c.header('Content-Type', 'text/csv');
  c.header('Content-Disposition', `attachment; filename="ack-report-${announcementId}.csv"`);
  return c.body(csv);
});
