/**
 * Ack escalation config routes (§19.9).
 * Configure what happens when an announcement's ack deadline passes with non-responders.
 */

import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../database.js';
import { announcementFor } from '../lib/announcement-access.js';
import {
  deleteEscalationConfig,
  getEscalationConfig,
  listAcksWithPartner,
  listEscalationEvents,
  replaceEscalationContacts,
  upsertEscalationConfig,
} from '../repositories/ack-escalation.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const ackEscalationRoute = new Hono<HonoEnv>();
ackEscalationRoute.use(orgContext);

const configSchema = z.object({
  delayHours: z.number().int().min(0).max(720).default(24),
  createTicket: z.boolean().default(false),
  ticketProvider: z.enum(['linear', 'jira']).optional(),
  ticketProject: z.string().max(200).optional(),
  emailSubject: z.string().max(500).optional(),
  emailBody: z.string().max(5000).optional(),
  contacts: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        email: z.string().email(),
      }),
    )
    .max(20)
    .default([]),
});

// GET /api/announcements/:id/ack-escalation
ackEscalationRoute.get('/:id/ack-escalation', async (c) => {
  const { id } = c.req.param();
  const orgId = c.get('orgId') as string;
  const db = getDb();
  const seen = await announcementFor(c, id, false);
  if ('response' in seen) return seen.response;

  const config = await getEscalationConfig(db, orgId, id);

  const events = config ? await listEscalationEvents(db, config.id) : [];
  return c.json({ config: config ?? null, events });
});

// PUT /api/announcements/:id/ack-escalation — create or replace
ackEscalationRoute.put('/:id/ack-escalation', zValidator('json', configSchema), async (c) => {
  const { id } = c.req.param();
  const orgId = c.get('orgId') as string;
  const body = c.req.valid('json');
  const db = getDb();

  const access = await announcementFor(c, id, true);
  if ('response' in access) return access.response;

  // Upsert config
  const config = await upsertEscalationConfig(db, orgId, id, {
    delayHours: body.delayHours,
    createTicket: body.createTicket,
    ticketProvider: body.ticketProvider ?? null,
    ticketProject: body.ticketProject ?? null,
    emailSubject: body.emailSubject ?? null,
    emailBody: body.emailBody ?? null,
  });
  if (!config) return c.json({ error: 'Failed to save config' }, 500);

  // Replace contacts
  const contacts = await replaceEscalationContacts(db, config.id, body.contacts);
  return c.json({ config: { ...config, contacts } });
});

// DELETE /api/announcements/:id/ack-escalation
ackEscalationRoute.delete('/:id/ack-escalation', async (c) => {
  const { id } = c.req.param();
  const orgId = c.get('orgId') as string;
  const db = getDb();
  const access = await announcementFor(c, id, true);
  if ('response' in access) return access.response;

  await deleteEscalationConfig(db, orgId, id);
  return c.json({ ok: true });
});

// GET /api/announcements/:id/ack-progress — per-partner ack status summary
ackEscalationRoute.get('/:id/ack-progress', async (c) => {
  const { id } = c.req.param();
  const orgId = c.get('orgId') as string;
  const db = getDb();

  const seen = await announcementFor(c, id, false);
  if ('response' in seen) return seen.response;
  const { announcement: ann } = seen;

  const acks = await listAcksWithPartner(db, id);
  const total = acks.length;
  const acknowledged = acks.filter((a) => a.status === 'acknowledged').length;
  const extended = acks.filter((a) => a.status === 'extended').length;
  const pending = acks.filter((a) => a.status === 'pending').length;

  return c.json({
    announcementId: id,
    deadline: ann.ackDeadlineAt,
    total,
    acknowledged,
    extended,
    pending,
    acks: acks.map((a) => ({
      id: a.id,
      partnerId: a.partnerId,
      partnerName: (a.partner as { name: string } | null)?.name ?? a.channelLabel ?? '—',
      status: a.status,
      acknowledgedAt: a.acknowledgedAt,
      extensionNote: a.extensionNote,
      nudgeCount: a.nudgeCount,
      platform: a.platform,
    })),
  });
});
