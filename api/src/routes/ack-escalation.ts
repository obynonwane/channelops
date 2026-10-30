/**
 * Ack escalation config routes (§19.9).
 * Configure what happens when an announcement's ack deadline passes with non-responders.
 */

import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { eq, and } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  ackEscalationConfigs,
  ackEscalationContacts,
  ackEscalationEvents,
  announcementAcks,
  announcements,
  partners,
} from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const ackEscalationRoute = new Hono<HonoEnv>();
ackEscalationRoute.use(orgContext);

const configSchema = z.object({
  delayHours:     z.number().int().min(0).max(720).default(24),
  createTicket:   z.boolean().default(false),
  ticketProvider: z.enum(['linear', 'jira']).optional(),
  ticketProject:  z.string().max(200).optional(),
  emailSubject:   z.string().max(500).optional(),
  emailBody:      z.string().max(5000).optional(),
  contacts: z.array(z.object({
    name:  z.string().min(1).max(200),
    email: z.string().email(),
  })).max(20).default([]),
});

// GET /api/announcements/:id/ack-escalation
ackEscalationRoute.get('/:id/ack-escalation', async c => {
  const { id } = c.req.param();
  const orgId = c.get('orgId') as string;
  const db = getDb();

  const config = await db.query.ackEscalationConfigs.findFirst({
    where: and(
      eq(ackEscalationConfigs.announcementId, id),
      eq(ackEscalationConfigs.orgId, orgId),
    ),
    with: { contacts: true },
  });

  const events = config
    ? await db.query.ackEscalationEvents.findMany({
        where: eq(ackEscalationEvents.configId, config.id),
        with: { partner: { columns: { id: true, name: true } } },
        orderBy: (e, { desc }) => [desc(e.escalatedAt)],
      })
    : [];

  return c.json({ config: config ?? null, events });
});

// PUT /api/announcements/:id/ack-escalation — create or replace
ackEscalationRoute.put('/:id/ack-escalation', zValidator('json', configSchema), async c => {
  const { id } = c.req.param();
  const orgId = c.get('orgId') as string;
  const body = c.req.valid('json');
  const db = getDb();

  const ann = await db.query.announcements.findFirst({
    where: and(eq(announcements.id, id), eq(announcements.orgId, orgId)),
    columns: { id: true },
  });
  if (!ann) return c.json({ error: 'Announcement not found' }, 404);

  // Upsert config
  const [config] = await db.insert(ackEscalationConfigs).values({
    announcementId: id,
    orgId,
    delayHours:     body.delayHours,
    createTicket:   body.createTicket,
    ticketProvider: body.ticketProvider ?? null,
    ticketProject:  body.ticketProject ?? null,
    emailSubject:   body.emailSubject ?? null,
    emailBody:      body.emailBody ?? null,
  }).onConflictDoUpdate({
    target: ackEscalationConfigs.announcementId,
    set: {
      delayHours:     body.delayHours,
      createTicket:   body.createTicket,
      ticketProvider: body.ticketProvider ?? null,
      ticketProject:  body.ticketProject ?? null,
      emailSubject:   body.emailSubject ?? null,
      emailBody:      body.emailBody ?? null,
    },
  }).returning();

  if (!config) return c.json({ error: 'Failed to save config' }, 500);

  // Replace contacts
  await db.delete(ackEscalationContacts).where(eq(ackEscalationContacts.configId, config.id));
  if (body.contacts.length > 0) {
    await db.insert(ackEscalationContacts)
      .values(body.contacts.map(ct => ({ configId: config.id, ...ct })));
  }

  const contacts = await db.query.ackEscalationContacts.findMany({
    where: eq(ackEscalationContacts.configId, config.id),
  });

  return c.json({ config: { ...config, contacts } });
});

// DELETE /api/announcements/:id/ack-escalation
ackEscalationRoute.delete('/:id/ack-escalation', async c => {
  const { id } = c.req.param();
  const orgId = c.get('orgId') as string;
  const db = getDb();

  await db.delete(ackEscalationConfigs)
    .where(and(
      eq(ackEscalationConfigs.announcementId, id),
      eq(ackEscalationConfigs.orgId, orgId),
    ));
  return c.json({ ok: true });
});

// GET /api/announcements/:id/ack-progress — per-partner ack status summary
ackEscalationRoute.get('/:id/ack-progress', async c => {
  const { id } = c.req.param();
  const orgId = c.get('orgId') as string;
  const db = getDb();

  const ann = await db.query.announcements.findFirst({
    where: and(eq(announcements.id, id), eq(announcements.orgId, orgId)),
    columns: { id: true, ackDeadlineAt: true },
  });
  if (!ann) return c.json({ error: 'Announcement not found' }, 404);

  const acks = await db.query.announcementAcks.findMany({
    where: eq(announcementAcks.announcementId, id),
    with: {
      partner: { columns: { id: true, name: true } },
    },
    orderBy: (a, { asc }) => [asc(a.createdAt)],
  });

  const total        = acks.length;
  const acknowledged = acks.filter(a => a.status === 'acknowledged').length;
  const extended     = acks.filter(a => a.status === 'extended').length;
  const pending      = acks.filter(a => a.status === 'pending').length;

  return c.json({
    announcementId: id,
    deadline: ann.ackDeadlineAt,
    total,
    acknowledged,
    extended,
    pending,
    acks: acks.map(a => ({
      id:              a.id,
      partnerId:       a.partnerId,
      partnerName:     (a.partner as { name: string } | null)?.name ?? '—',
      status:          a.status,
      acknowledgedAt:  a.acknowledgedAt,
      extensionNote:   a.extensionNote,
      nudgeCount:      a.nudgeCount,
      platform:        a.platform,
    })),
  });
});
