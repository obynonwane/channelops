/**
 * Ack config routes (§19.8) — per-announcement acknowledgment settings,
 * per-partner actions, manual follow-up blast, and CSV export.
 */

import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { announcementFor } from '../lib/announcement-access.js';
import {
  endAckConfig,
  getAckConfig,
  getAckForPartner,
  listAcksForExport,
  listPartnerNamesByIds,
  listPendingAcks,
  markAckDone,
  markAckRemoved,
  nudgeAck,
  upsertAckConfig,
} from '../repositories/ack-configs.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const ackConfigRoute = new Hono<HonoEnv>();
ackConfigRoute.use(orgContext);

const upsertSchema = z.object({
  intervalHours: z.number().int().min(1).max(168).default(24),
  deadlineAt: z.string().datetime(),
  maxReminders: z.number().int().min(1).max(20).default(3),
  allowExtension: z.boolean().default(true),
});

// POST /api/announcements/:id/ack-config — create or update
ackConfigRoute.post('/:id/ack-config', zValidator('json', upsertSchema), async (c) => {
  const orgId = c.get('orgId') as string;
  const announcementId = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const access = await announcementFor(c, announcementId, true);
  if ('response' in access) return access.response;

  const cfg = await upsertAckConfig(db, orgId, announcementId, {
    intervalHours: body.intervalHours,
    deadlineAt: new Date(body.deadlineAt),
    maxReminders: body.maxReminders,
    allowExtension: body.allowExtension,
  });
  return c.json({ config: cfg }, 200);
});

// GET /api/announcements/:id/ack-config
ackConfigRoute.get('/:id/ack-config', async (c) => {
  const orgId = c.get('orgId') as string;
  const announcementId = c.req.param('id');
  const db = getDb();

  const access = await announcementFor(c, announcementId, false);
  if ('response' in access) return access.response;

  const cfg = await getAckConfig(db, orgId, announcementId);
  if (!cfg) return c.json({ error: 'Not found' }, 404);
  return c.json({ config: cfg });
});

// DELETE /api/announcements/:id/ack-config — end all reminders
ackConfigRoute.delete('/:id/ack-config', async (c) => {
  const orgId = c.get('orgId') as string;
  const announcementId = c.req.param('id');
  const db = getDb();

  const access = await announcementFor(c, announcementId, true);
  if ('response' in access) return access.response;

  const ended = await endAckConfig(db, orgId, announcementId);

  if (!ended) return c.json({ error: 'Not found' }, 404);
  return c.json({ ok: true, status: 'ended' });
});

const partnerActionSchema = z.object({
  action: z.enum(['mark_done', 'send_now', 'remove']),
});

// PATCH /api/announcements/:id/ack/:partnerId — per-partner actions
ackConfigRoute.patch('/:id/ack/:partnerId', zValidator('json', partnerActionSchema), async (c) => {
  const orgId = c.get('orgId') as string;
  const announcementId = c.req.param('id');
  const partnerId = c.req.param('partnerId');
  const { action } = c.req.valid('json');
  const db = getDb();

  const access = await announcementFor(c, announcementId, true);
  if ('response' in access) return access.response;

  const ack = await getAckForPartner(db, announcementId, partnerId);
  if (!ack) return c.json({ error: 'Ack record not found' }, 404);

  if (action === 'mark_done') {
    await markAckDone(db, ack.id);
    return c.json({ ok: true, status: 'acknowledged' });
  }

  if (action === 'remove') {
    await markAckRemoved(db, ack.id);
    return c.json({ ok: true, status: 'removed' });
  }

  if (action === 'send_now') {
    // Immediate nudge — enqueue a one-off ack reminder for this partner
    // The worker's ack-poll processor handles the actual send; we flag it
    // by setting nudgeCount to signal the worker to prioritise this partner.
    await nudgeAck(db, ack.id, ack.nudgeCount);
    return c.json({ ok: true, queued: true });
  }

  return c.json({ error: 'Unknown action' }, 400);
});

// POST /api/announcements/:id/ack-followup — manual blast to all pending now
ackConfigRoute.post('/:id/ack-followup', async (c) => {
  const orgId = c.get('orgId') as string;
  const announcementId = c.req.param('id');
  const db = getDb();

  const access = await announcementFor(c, announcementId, true);
  if ('response' in access) return access.response;

  const cfg = await getAckConfig(db, orgId, announcementId);
  if (!cfg) return c.json({ error: 'No ack config found' }, 404);
  if (cfg.status === 'ended') return c.json({ error: 'Ack config is ended' }, 409);

  // Bump nudgeCount on all pending acks to signal the worker to send now
  const pending = await listPendingAcks(db, announcementId);
  if (pending.length === 0) return c.json({ ok: true, sent: 0, message: 'No pending acknowledgments' });

  for (const ack of pending) {
    await nudgeAck(db, ack.id, ack.nudgeCount);
  }

  return c.json({ ok: true, sent: pending.length });
});

// GET /api/announcements/:id/ack-export — CSV download
ackConfigRoute.get('/:id/ack-export', async (c) => {
  const orgId = c.get('orgId') as string;
  const announcementId = c.req.param('id');
  const db = getDb();

  const access = await announcementFor(c, announcementId, false);
  if ('response' in access) return access.response;

  const acks = await listAcksForExport(db, announcementId);
  // Load partner names
  const partnerIds = [...new Set(acks.map((a) => a.partnerId).filter(Boolean))] as string[];
  const partnerRows = partnerIds.length > 0 ? await listPartnerNamesByIds(db, orgId, partnerIds) : [];
  const partnerMap = Object.fromEntries(partnerRows.map((p) => [p.id, p.name]));

  const headers = ['partner_id', 'partner_name', 'status', 'acknowledged_at', 'platform', 'nudge_count', 'created_at'];
  const rows = acks.map((a) => [
    a.partnerId ?? '',
    partnerMap[a.partnerId ?? ''] ?? a.channelLabel ?? '',
    a.status,
    a.acknowledgedAt?.toISOString() ?? '',
    a.platform ?? '',
    String(a.nudgeCount ?? 0),
    a.createdAt.toISOString(),
  ]);

  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  c.header('Content-Type', 'text/csv');
  c.header('Content-Disposition', `attachment; filename="ack-report-${announcementId}.csv"`);
  return c.body(csv);
});
