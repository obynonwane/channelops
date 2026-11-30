import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, desc, max, gte, ne, count, sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { correctionQueue, channelDispatchQueue } from '../queues.js';
import {
  spaces,
  announcementVersions,
  correctionLog,
  linkClicks,
  approvalVotes,
  users,
  announcementAcks,
  partners,
  platformConnections,
  smsCreditAccounts,
  getSystemSetting,
  announcements as announcementsTable,
  deliveryLog,
} from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { logActivity } from '../services/activity.js';
import { sendEmail } from '../services/mailer.js';
import { announcementApprovedEmail, announcementRejectedEmail } from '../services/email-templates.js';
import { getAppName, getLogoUrl } from '../db/lib/system-settings.js';
import {
  createDraft,
  formatAnnouncement,
  testSendAnnouncement,
  submitAnnouncement,
  castApprovalVote,
  rejectAnnouncement,
  cancelAnnouncement,
} from '../services/announcement.js';
import {
  getAnnouncement,
  getVariants,
  listAnnouncements,
  updateAnnouncementStatus,
  updateAnnouncement,
} from '../repositories/announcements.js';
import { getDeliveryStatus } from '../repositories/delivery.js';
import type { HonoEnv } from '../hono-types.js';

export const announcementsRoute = new Hono<HonoEnv>();

announcementsRoute.use(orgContext);

const createSchema = z.object({
  spaceId: z.string().uuid(),
  title: z.string().min(1).max(200),
  source: z.string().min(1),
  sendAt: z.string().datetime().optional(),
  emailSubject: z.string().max(200).optional(),
  emailDomainId: z.string().uuid().optional(),
  attachmentUrls: z.array(z.string().url()).max(5).optional(),
});

// Create a draft.
announcementsRoute.post('/', zValidator('json', createSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const { spaceId, title, source, sendAt, emailSubject, emailDomainId, attachmentUrls } = c.req.valid('json');
  const db = getDb();

  try {
    const announcement = await createDraft(db, {
      orgId,
      spaceId,
      title,
      source,
      createdBy: userId,
      ...(sendAt && { sendAt: new Date(sendAt) }),
      ...(emailSubject && { emailSubject }),
      ...(emailDomainId && { emailDomainId }),
      ...(attachmentUrls && attachmentUrls.length > 0 && { attachmentUrls }),
    });
    await logActivity(db, {
      orgId,
      actorId: userId,
      action: 'announcement.created',
      spaceId,
      targetType: 'announcement',
      targetId: announcement.id,
      metadata: { title },
    });
    return c.json({ announcement }, 201);
  } catch {
    return c.json({ error: 'Failed to create announcement' }, 500);
  }
});

// List announcements (optionally filtered by spaceId query param).
announcementsRoute.get('/', async (c) => {
  const orgId = c.get('orgId');
  const { spaceId } = c.req.query() as { spaceId?: string };
  const db = getDb();
  try {
    const items = await listAnnouncements(db, orgId, spaceId);
    return c.json({ announcements: items });
  } catch {
    return c.json({ error: 'Failed to load announcements' }, 500);
  }
});

// Get one announcement.
announcementsRoute.get('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();
  try {
    const announcement = await getAnnouncement(db, id, orgId);
    if (!announcement) return c.json({ error: 'Not found' }, 404);
    return c.json({ announcement });
  } catch {
    return c.json({ error: 'Failed to load announcement' }, 500);
  }
});

const updateSchema = z.object({
  sendAt: z.string().datetime().nullable().optional(),
  source: z.string().min(1).optional(),
  title: z.string().min(1).max(200).optional(),
  trackLinks: z.boolean().optional(),
  localTimeSend: z.boolean().optional(),
  emailSubject: z.string().max(200).nullable().optional(),
  requestAck: z.boolean().optional(),
  ackDeadlineAt: z.string().datetime().nullable().optional(),
});

// Update draft fields before submitting. Auto-saves a version when source changes.
announcementsRoute.patch('/:id', zValidator('json', updateSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) return c.json({ error: 'Not found' }, 404);
  if (announcement.status !== 'draft') {
    return c.json({ error: 'Can only update draft announcements' }, 400);
  }

  // Auto-save version snapshot when source is being changed
  if (body.source !== undefined && body.source !== announcement.source) {
    const maxVerRows = await db
      .select({ maxVer: max(announcementVersions.version) })
      .from(announcementVersions)
      .where(eq(announcementVersions.announcementId, id));
    const maxVer = maxVerRows[0]?.maxVer ?? 0;
    await db.insert(announcementVersions).values({
      announcementId: id,
      version: maxVer + 1,
      source: announcement.source,
      savedBy: userId,
      saveType: 'auto',
    });
  }

  const updated = await updateAnnouncement(db, id, orgId, {
    ...(body.sendAt !== undefined && { sendAt: body.sendAt ? new Date(body.sendAt) : null }),
    ...(body.source !== undefined && { source: body.source }),
    ...(body.title !== undefined && { title: body.title }),
    ...(body.trackLinks !== undefined && { trackLinks: body.trackLinks }),
    ...(body.localTimeSend !== undefined && { localTimeSend: body.localTimeSend }),
    ...(body.emailSubject !== undefined && { emailSubject: body.emailSubject }),
    ...(body.requestAck !== undefined && { requestAck: body.requestAck }),
    ...(body.ackDeadlineAt !== undefined && {
      ackDeadlineAt: body.ackDeadlineAt ? new Date(body.ackDeadlineAt) : null,
    }),
  });
  await logActivity(db, {
    orgId,
    actorId: userId,
    action: 'announcement.updated',
    spaceId: announcement.spaceId,
    targetType: 'announcement',
    targetId: id,
    metadata: { title: announcement.title },
  });
  return c.json({ announcement: updated });
});

// Format — call Claude for all platforms in the space.
announcementsRoute.post('/:id/format', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const result = await formatAnnouncement(db, id, orgId);
    return c.json(result);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

// Send to test channels (immediate, status unchanged).
announcementsRoute.post('/:id/test', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const result = await testSendAnnouncement(db, id, orgId);
    return c.json(result);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

// Submit for approval (or send immediately if approval_mode is off).
const submitSchema = z.object({
  sendAt: z.string().datetime().optional(),
  urgent: z.boolean().optional(),
  escalationTimeoutHours: z.number().int().min(1).max(720).optional(),
  escalationAction: z.enum(['expire', 'auto_approve', 'escalate']).optional(),
});

const submitSchemaFull = submitSchema.extend({ force: z.boolean().optional() });

announcementsRoute.post('/:id/submit', zValidator('json', submitSchemaFull), async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();
  const body = c.req.valid('json');

  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) return c.json({ error: 'Not found' }, 404);

  // Duplicate send guard — warn if same title was sent in the last 30 minutes
  if (!body.force) {
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);
    const recent = await db
      .select({ id: announcementsTable.id, title: announcementsTable.title, updatedAt: announcementsTable.updatedAt })
      .from(announcementsTable)
      .where(
        and(
          eq(announcementsTable.orgId, orgId),
          eq(announcementsTable.title, announcement.title),
          gte(announcementsTable.updatedAt, thirtyMinutesAgo),
          ne(announcementsTable.id, id),
          eq(announcementsTable.status, 'sent'),
        ),
      )
      .limit(1);

    if (recent.length > 0) {
      const minutesAgo = Math.round((Date.now() - recent[0]!.updatedAt.getTime()) / 60000);
      return c.json(
        {
          warning: `An announcement with the same title was sent ${minutesAgo} minute${minutesAgo === 1 ? '' : 's'} ago. Add force: true to send anyway.`,
          conflictId: recent[0]!.id,
          requiresConfirmation: true,
        },
        409,
      );
    }
  }

  // Volume anomaly detection — warn if this send is 3× the 30-day rolling daily average
  if (!body.force) {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [thirtyDayResult] = await db
      .select({ total: count() })
      .from(deliveryLog)
      .innerJoin(announcementsTable, eq(deliveryLog.announcementId, announcementsTable.id))
      .where(and(eq(announcementsTable.orgId, orgId), gte(deliveryLog.sentAt, thirtyDaysAgo)));

    const [dayResult] = await db
      .select({ total: count() })
      .from(deliveryLog)
      .innerJoin(announcementsTable, eq(deliveryLog.announcementId, announcementsTable.id))
      .where(and(eq(announcementsTable.orgId, orgId), gte(deliveryLog.sentAt, oneDayAgo)));

    const thirtyDayTotal = thirtyDayResult?.total ?? 0;
    const dayTotal = dayResult?.total ?? 0;
    const dailyAvg = thirtyDayTotal / 30;

    if (dailyAvg > 0 && dayTotal > dailyAvg * 3) {
      return c.json(
        {
          warning: `This announcement would send to significantly more channels than your 30-day daily average (${dayTotal} vs ~${Math.round(dailyAvg)} avg/day). Add force: true to send anyway.`,
          volumeAnomaly: true,
          currentDayCount: dayTotal,
          dailyAverage: Math.round(dailyAvg),
          requiresConfirmation: true,
        },
        409,
      );
    }
  }

  if (body.sendAt) {
    await updateAnnouncementStatus(db, id, orgId, 'draft', { sendAt: new Date(body.sendAt) });
  }

  const space = await db.query.spaces.findFirst({
    where: eq(spaces.id, announcement.spaceId),
  });

  // Optional AI content moderation — gated by CONTENT_MODERATION_ENABLED env var
  // Returns a 422 with a flag if content looks like spam/phishing/abuse
  if (process.env['CONTENT_MODERATION_ENABLED'] === 'true' && !body.force) {
    try {
      const Anthropic = (await import('@anthropic-ai/sdk')).default;
      const ai = new Anthropic({ apiKey: process.env['ANTHROPIC_API_KEY'] });
      const resp = await ai.messages.create({
        model: 'claude-haiku-4-5',
        max_tokens: 128,
        messages: [
          {
            role: 'user',
            content: `Is the following business announcement message spam, phishing, or abusive? Reply with JSON: {"flagged": boolean, "reason": string}.\n\nMessage:\n${announcement.source.slice(0, 2000)}`,
          },
        ],
      });
      const raw = resp.content[0]?.type === 'text' ? resp.content[0].text : '';
      const parsed = JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] ?? '{}') as { flagged?: boolean; reason?: string };
      if (parsed.flagged) {
        return c.json(
          { error: `Content flagged by moderation: ${parsed.reason ?? 'policy violation'}`, contentFlagged: true },
          422,
        );
      }
    } catch {
      // Moderation failure is non-blocking — continue with send
    }
  }

  try {
    const submitOpts: { urgent?: boolean; escalationTimeoutHours?: number; escalationAction?: string } = {};
    if (body.urgent !== undefined) submitOpts.urgent = body.urgent;
    if (body.escalationTimeoutHours !== undefined) submitOpts.escalationTimeoutHours = body.escalationTimeoutHours;
    if (body.escalationAction !== undefined) submitOpts.escalationAction = body.escalationAction;
    const result = await submitAnnouncement(db, id, orgId, space?.approvalMode ?? false, submitOpts);
    const userId = c.get('userId');
    await logActivity(db, {
      orgId,
      actorId: userId,
      action: 'announcement.submitted',
      spaceId: announcement.spaceId,
      targetType: 'announcement',
      targetId: id,
      metadata: { title: announcement.title },
    });
    return c.json(result);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

// Approve a pending_approval announcement (quorum-aware).
announcementsRoute.post('/:id/approve', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const result = await castApprovalVote(db, id, orgId, userId, 'approved');
    const ann = await getAnnouncement(db, id, orgId);
    await logActivity(db, {
      orgId,
      actorId: userId,
      action: 'announcement.approved',
      spaceId: ann?.spaceId,
      targetType: 'announcement',
      targetId: id,
      metadata: { title: ann?.title },
    });

    if (ann && result.status !== 'pending_quorum') {
      const submitter =
        ann.createdBy !== userId
          ? await db.query.users.findFirst({ where: eq(users.id, ann.createdBy), columns: { email: true, name: true } })
          : null;
      if (submitter?.email) {
        Promise.all([getAppName(), getLogoUrl()])
          .then(([an, logo]) =>
            sendEmail({
              to: submitter.email,
              subject: `Your announcement has been approved`,
              html: announcementApprovedEmail({
                submitterName: submitter.name,
                announcementTitle: ann.title,
                dashboardUrl: `${process.env['WEB_APP_URL'] ?? process.env['APP_URL'] ?? ''}/announcements/${id}`,
                appName: an,
                ...(logo && { logoUrl: logo }),
              }),
              text: `Hi ${submitter.name},\n\nYour announcement "${ann.title}" has been approved and queued for delivery.`,
            }),
          )
          .catch((err) => console.error('[approve] email failed:', err));
      }
    }

    return c.json(result);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

// Reject a pending_approval announcement (returns to draft).
const rejectSchema = z.object({ note: z.string().max(2000).optional() });

announcementsRoute.post('/:id/reject', zValidator('json', rejectSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const db = getDb();
  const { note } = c.req.valid('json');

  try {
    const result = await castApprovalVote(db, id, orgId, userId, 'rejected', note);
    const ann = await getAnnouncement(db, id, orgId);
    await logActivity(db, {
      orgId,
      actorId: userId,
      action: 'announcement.rejected',
      spaceId: ann?.spaceId,
      targetType: 'announcement',
      targetId: id,
      metadata: { title: ann?.title, note },
    });

    if (ann && ann.createdBy !== userId) {
      const [submitter, reviewer] = await Promise.all([
        db.query.users.findFirst({ where: eq(users.id, ann.createdBy), columns: { email: true, name: true } }),
        db.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true } }),
      ]);
      if (submitter?.email) {
        Promise.all([getAppName(), getLogoUrl()])
          .then(([an, logo]) =>
            sendEmail({
              to: submitter.email,
              subject: `Your announcement was returned for revisions`,
              html: announcementRejectedEmail({
                submitterName: submitter.name,
                announcementTitle: ann.title,
                reviewerName: reviewer?.name ?? 'A reviewer',
                note,
                dashboardUrl: `${process.env['WEB_APP_URL'] ?? process.env['APP_URL'] ?? ''}/announcements/${id}`,
                appName: an,
                ...(logo && { logoUrl: logo }),
              }),
              text: `Hi ${submitter.name},\n\nYour announcement "${ann.title}" was returned for revisions by ${reviewer?.name ?? 'a reviewer'}.${note ? `\n\nNote: ${note}` : ''}`,
            }),
          )
          .catch((err) => console.error('[reject] email failed:', err));
      }
    }

    return c.json(result);
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

// List approval votes for an announcement.
announcementsRoute.get('/:id/votes', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const announcement = await getAnnouncement(db, id, orgId);
    if (!announcement) return c.json({ error: 'Not found' }, 404);

    const votes = await db
      .select({
        id: approvalVotes.id,
        approverId: approvalVotes.approverId,
        approverName: users.name,
        approverEmail: users.email,
        vote: approvalVotes.vote,
        note: approvalVotes.note,
        votedAt: approvalVotes.votedAt,
      })
      .from(approvalVotes)
      .leftJoin(users, eq(approvalVotes.approverId, users.id))
      .where(eq(approvalVotes.announcementId, id));

    return c.json({ votes });
  } catch {
    return c.json({ error: 'Failed to load votes' }, 500);
  }
});

// Cancel a scheduled announcement.
announcementsRoute.post('/:id/cancel', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const ann = await getAnnouncement(db, id, orgId);
    await cancelAnnouncement(db, id, orgId);
    await logActivity(db, {
      orgId,
      actorId: userId,
      action: 'announcement.cancelled',
      spaceId: ann?.spaceId,
      targetType: 'announcement',
      targetId: id,
      metadata: { title: ann?.title },
    });
    return c.json({ status: 'cancelled' });
  } catch (err) {
    return c.json({ error: String(err) }, 400);
  }
});

// Get delivery status per channel.
announcementsRoute.get('/:id/delivery', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const announcement = await getAnnouncement(db, id, orgId);
    if (!announcement) return c.json({ error: 'Not found' }, 404);
    const rows = await getDeliveryStatus(db, id);
    return c.json({ delivery: rows });
  } catch {
    return c.json({ error: 'Failed to load delivery status' }, 500);
  }
});

// Get formatted variants per platform.
announcementsRoute.get('/:id/variants', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const announcement = await getAnnouncement(db, id, orgId);
    if (!announcement) return c.json({ error: 'Not found' }, 404);
    const rows = await getVariants(db, id);
    return c.json({ variants: rows });
  } catch {
    return c.json({ error: 'Failed to load variants' }, 500);
  }
});

// Get link click stats for an announcement.
announcementsRoute.get('/:id/link-stats', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const announcement = await getAnnouncement(db, id, orgId);
    if (!announcement) return c.json({ error: 'Not found' }, 404);
    const clicks = await db.query.linkClicks.findMany({
      where: eq(linkClicks.announcementId, id),
    });
    return c.json({ links: clicks });
  } catch {
    return c.json({ error: 'Failed to load link stats' }, 500);
  }
});

// ── Version history ──────────────────────────────────────────────────────────

// GET /announcements/:id/versions — list saved draft versions
announcementsRoute.get('/:id/versions', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const announcement = await getAnnouncement(db, id, orgId);
    if (!announcement) return c.json({ error: 'Not found' }, 404);

    const versions = await db.query.announcementVersions.findMany({
      where: eq(announcementVersions.announcementId, id),
      orderBy: [desc(announcementVersions.version)],
    });

    return c.json({ versions });
  } catch {
    return c.json({ error: 'Failed to load versions' }, 500);
  }
});

const saveVersionSchema = z.object({
  saveType: z.enum(['manual', 'auto', 'ai', 'submit']).optional().default('manual'),
});

// POST /announcements/:id/versions — explicitly save current draft as a new version
announcementsRoute.post('/:id/versions', zValidator('json', saveVersionSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const { saveType } = c.req.valid('json');
  const db = getDb();

  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) return c.json({ error: 'Not found' }, 404);

  const maxVerRows = await db
    .select({ maxVer: max(announcementVersions.version) })
    .from(announcementVersions)
    .where(eq(announcementVersions.announcementId, id));
  const maxVer = maxVerRows[0]?.maxVer ?? 0;

  const [version] = await db
    .insert(announcementVersions)
    .values({
      announcementId: id,
      version: maxVer + 1,
      source: announcement.source,
      savedBy: userId,
      saveType,
    })
    .returning();

  return c.json({ version }, 201);
});

// POST /announcements/:id/versions/:version/restore — restore a version's source
announcementsRoute.post('/:id/versions/:version/restore', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const versionNum = parseInt(c.req.param('version'), 10);
  const db = getDb();

  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) return c.json({ error: 'Not found' }, 404);
  if (announcement.status !== 'draft') {
    return c.json({ error: 'Can only restore on draft announcements' }, 400);
  }

  const snap = await db.query.announcementVersions.findFirst({
    where: and(eq(announcementVersions.announcementId, id), eq(announcementVersions.version, versionNum)),
  });
  if (!snap) return c.json({ error: 'Version not found' }, 404);

  const updated = await updateAnnouncement(db, id, orgId, {
    source: snap.source,
    updatedAt: new Date(),
  });

  return c.json({ announcement: updated });
});

// ── Message correction ───────────────────────────────────────────────────────

const correctionSchema = z.object({
  correctedSource: z.string().min(1),
  correctionType: z.enum(['edit', 'follow_up', 'both']).optional().default('both'),
});

// POST /announcements/:id/correct — submit a correction for a sent announcement
announcementsRoute.post('/:id/correct', zValidator('json', correctionSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const { correctedSource, correctionType } = c.req.valid('json');
  const db = getDb();

  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) return c.json({ error: 'Not found' }, 404);
  if (announcement.status !== 'sent') {
    return c.json({ error: 'Corrections can only be submitted for sent announcements' }, 400);
  }

  const rows = await db
    .insert(correctionLog)
    .values({
      announcementId: id,
      orgId,
      correctedSource,
      correctionType,
      correctedBy: userId,
      status: 'pending',
    })
    .returning({ id: correctionLog.id, status: correctionLog.status });

  const correction = rows[0];
  if (!correction) return c.json({ error: 'Failed to create correction' }, 500);

  // Enqueue the correction dispatch job — worker fans out to all channels
  await correctionQueue.add('dispatch', { correctionId: correction.id });

  return c.json({ correctionId: correction.id, status: correction.status }, 201);
});

// Link unfurl — fetch Open Graph metadata for a URL to show a preview in the composer.
// Results are cached for 1 hour on the client; no server-side caching here.
announcementsRoute.post('/unfurl', async (c) => {
  let body: { url?: string };
  try {
    body = await c.req.json<{ url?: string }>();
  } catch {
    return c.json({ error: 'Invalid request body' }, 400);
  }

  if (!body.url) return c.json({ error: 'url is required' }, 400);

  let parsed: URL;
  try {
    parsed = new URL(body.url);
  } catch {
    return c.json({ error: 'Invalid URL' }, 400);
  }

  // Only allow http/https to avoid SSRF on internal URLs
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return c.json({ error: 'Only http/https URLs are supported' }, 400);
  }

  try {
    const timeoutMsStr = await getSystemSetting('link_preview_timeout_ms');
    const timeoutMs = parseInt(timeoutMsStr, 10) || 5000;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    const res = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: { 'User-Agent': 'ChannelOpsBot/1.0 (link preview)' },
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return c.json({ preview: null, reason: `Upstream returned ${res.status}` });
    }

    const html = await res.text();

    // Extract Open Graph tags
    const getMeta = (prop: string): string | null => {
      const match =
        html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i')) ??
        html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i'));
      return match?.[1] ?? null;
    };

    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);

    const preview = {
      url: parsed.toString(),
      title: getMeta('og:title') ?? getMeta('twitter:title') ?? titleMatch?.[1]?.trim() ?? null,
      description: getMeta('og:description') ?? getMeta('description') ?? getMeta('twitter:description') ?? null,
      image: getMeta('og:image') ?? getMeta('twitter:image') ?? null,
      siteName: getMeta('og:site_name') ?? null,
    };

    if (!preview.title && !preview.description) {
      return c.json({ preview: null, reason: 'No preview available — will appear as a plain link.' });
    }

    return c.json({ preview });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return c.json({ preview: null, reason: 'Request timed out' });
    }
    return c.json({ preview: null, reason: 'No preview available — will appear as a plain link.' });
  }
});

// ── Acknowledgment endpoints ─────────────────────────────────────────────────

// GET /announcements/:id/acks — list ack status per partner
announcementsRoute.get('/:id/acks', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const acks = await db
      .select({
        id: announcementAcks.id,
        partnerId: announcementAcks.partnerId,
        partnerName: partners.name,
        channelId: announcementAcks.channelId,
        status: announcementAcks.status,
        acknowledgedAt: announcementAcks.acknowledgedAt,
        extensionNote: announcementAcks.extensionNote,
        platform: announcementAcks.platform,
        createdAt: announcementAcks.createdAt,
      })
      .from(announcementAcks)
      .innerJoin(partners, eq(announcementAcks.partnerId, partners.id))
      .where(and(eq(announcementAcks.announcementId, id), eq(partners.orgId, orgId)));

    return c.json({ acks });
  } catch {
    return c.json({ error: 'Failed to load acknowledgments' }, 500);
  }
});

// POST /announcements/:id/acks/remind — send reminder to unacked partners
announcementsRoute.post('/:id/acks/remind', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const pending = await db
    .select({
      partnerId: announcementAcks.partnerId,
      ackToken: announcementAcks.ackToken,
      partnerName: partners.name,
    })
    .from(announcementAcks)
    .innerJoin(partners, eq(announcementAcks.partnerId, partners.id))
    .where(
      and(eq(announcementAcks.announcementId, id), eq(announcementAcks.status, 'pending'), eq(partners.orgId, orgId)),
    );

  const resendKey = process.env['RESEND_API_KEY'];
  const appUrl = process.env['APP_URL'] ?? 'https://app.channelops.io';
  let sent = 0;

  if (resendKey) {
    // Look up contact email for each pending partner from their meta field
    for (const row of pending) {
      if (!row.ackToken) continue;
      const partnerRecord = await db.query.partners.findFirst({
        where: eq(partners.id, row.partnerId),
        columns: { meta: true },
      });
      const meta = (partnerRecord?.meta ?? {}) as Record<string, unknown>;
      const contactEmail = typeof meta['contactEmail'] === 'string' ? meta['contactEmail'] : null;
      if (!contactEmail) continue; // skip partners with no email on file
      try {
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: process.env['EMAIL_FROM'] ?? 'ChannelOps <noreply@channelops.io>',
            to: contactEmail,
            subject: 'Reminder: your confirmation is needed',
            text: `Hi ${row.partnerName},\n\nThis is a reminder that your confirmation is needed.\n\nClick here to confirm: ${appUrl}/ack/${row.ackToken}\n\nIf you need more time, visit: ${appUrl}/ack/extend?token=${row.ackToken}`,
          }),
        });
        sent++;
      } catch {
        // non-fatal per partner
      }
    }
  }

  return c.json({ ok: true, pendingCount: pending.length, remindersSent: sent });
});

// Retry failed SMS sends for an announcement.
// Re-queues credits-path SMS channels that have status='failed' in delivery_log.
// Blocks if the org's credit balance is insufficient for all failed rows.
announcementsRoute.post('/:id/retry-sms-failed', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) return c.json({ error: 'Not found' }, 404);

  // Get all failed delivery rows with channel info
  const failedRows = await db.query.deliveryLog.findMany({
    where: and(eq(deliveryLog.announcementId, id), eq(deliveryLog.status, 'failed')),
    with: { channel: true },
  });

  // Filter to SMS channels using the credits path (no BYOK accountSid)
  const toRetry: Array<{ channelId: string; platformConnectionId: string }> = [];
  for (const row of failedRows) {
    const ch = (row as unknown as { channel: { platform: string; platformConnectionId: string } }).channel;
    if (ch?.platform !== 'sms') continue;
    const conn = await db.query.platformConnections.findFirst({
      where: eq(platformConnections.id, ch.platformConnectionId),
      columns: { meta: true },
    });
    const meta = conn?.meta as Record<string, unknown> | null;
    if (!meta?.['accountSid'])
      toRetry.push({ channelId: row.channelId, platformConnectionId: ch.platformConnectionId });
  }

  if (toRetry.length === 0) return c.json({ retried: 0 });

  // Credit check
  const acct = await db.query.smsCreditAccounts.findFirst({
    where: eq(smsCreditAccounts.orgId, orgId),
    columns: { balance: true },
  });
  const balance = acct?.balance ?? 0;
  if (balance < toRetry.length) {
    return c.json(
      {
        error: `Insufficient SMS credits. Need ${toRetry.length} credit${toRetry.length !== 1 ? 's' : ''} to retry all failed sends, but balance is ${balance}. Top up in Settings → SMS Credits.`,
      },
      402,
    );
  }

  // Re-queue each failed channel and reset its delivery status
  for (const { channelId } of toRetry) {
    await channelDispatchQueue.add('channel-dispatch', { announcementId: id, channelId, env: 'live' });
    await db
      .update(deliveryLog)
      .set({ status: 'pending', error: null })
      .where(and(eq(deliveryLog.announcementId, id), eq(deliveryLog.channelId, channelId)));
  }

  return c.json({ retried: toRetry.length });
});
