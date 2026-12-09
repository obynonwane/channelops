import { Hono, type Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { correctionQueue, channelDispatchQueue } from '../queues.js';
import { orgContext } from '../middleware/org-context.js';
import { logActivity } from '../services/activity.js';
import { sendEmail } from '../services/mailer.js';
import { announcementApprovedEmail, announcementRejectedEmail } from '../services/email-templates.js';
import { getAppName, getLogoUrl, getSystemSetting } from '../repositories/system-settings.js';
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
  findRecentlySentWithTitle,
} from '../repositories/announcements.js';
import {
  countDeliveriesSince,
  getDeliveryStatus,
  listFailedDeliveries,
  resetDeliveryToPending,
  RETRIABLE_STATUSES,
} from '../repositories/delivery.js';
import { getVersion, listVersions, saveVersion } from '../repositories/announcement-versions.js';
import { listApprovalVotes } from '../repositories/approval-votes.js';
import { createCorrection } from '../repositories/corrections.js';
import { listLinkClicksForAnnouncement } from '../repositories/link-clicks.js';
import { listAnnouncementAcks, listPendingAcksWithPartner } from '../repositories/ack.js';
import { getSpace } from '../repositories/spaces.js';
import { retryDelivery, type RetryOutcome } from '../services/delivery-retry.js';
import { canApproveInSpace, canDraftInSpace, canOperateSpace } from '../lib/space-access.js';
import { getUserContact } from '../repositories/users.js';
import { getPlatformConnection } from '../repositories/platform-connections.js';
import { getCreditBalance } from '../repositories/credit-accounts.js';
import type { HonoEnv } from '../hono-types.js';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';

export const announcementsRoute = new Hono<HonoEnv>();

const NOT_OPERATOR = { error: 'You need to be an operator in this space to do this.' };
const NOT_SPACE_ADMIN = { error: 'You need to be an admin of this space to do this.' };

async function mayApprove(c: Context<HonoEnv>, spaceId: string): Promise<boolean> {
  const space = await getSpace(getDb(), spaceId, c.get('orgId'));
  if (!space) return false;
  return canApproveInSpace(getDb(), c.get('userId'), c.get('orgRole'), space);
}

async function refuseUnlessApprover(c: Context<HonoEnv>, id: string): Promise<Response | null> {
  const announcement = await getAnnouncement(getDb(), id, c.get('orgId'));
  if (!announcement) return c.json({ error: 'Not found' }, 404);
  if (!(await mayApprove(c, announcement.spaceId))) return c.json(NOT_SPACE_ADMIN, 403);
  return null;
}

function mayOperate(c: Context<HonoEnv>, spaceId: string): Promise<boolean> {
  return canOperateSpace(getDb(), c.get('userId'), c.get('orgRole'), spaceId);
}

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
    await saveVersion(db, orgId, {
      announcementId: id,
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

  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) return c.json({ error: 'Not found' }, 404);
  if (!(await mayOperate(c, announcement.spaceId))) return c.json(NOT_OPERATOR, 403);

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
  const space = await getSpace(db, announcement.spaceId, orgId);
  const allowed = space?.approvalMode
    ? await canDraftInSpace(db, c.get('userId'), c.get('orgRole'), announcement.spaceId)
    : await mayOperate(c, announcement.spaceId);
  if (!allowed) return c.json(NOT_OPERATOR, 403);

  // Duplicate send guard — warn if same title was sent in the last 30 minutes
  if (!body.force) {
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);
    const recent = await findRecentlySentWithTitle(db, orgId, announcement.title, id, thirtyMinutesAgo);

    if (recent) {
      const minutesAgo = Math.round((Date.now() - recent.updatedAt.getTime()) / 60000);
      return c.json(
        {
          warning: `An announcement with the same title was sent ${minutesAgo} minute${minutesAgo === 1 ? '' : 's'} ago. Add force: true to send anyway.`,
          conflictId: recent.id,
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

    const [thirtyDayTotal, dayTotal] = await Promise.all([
      countDeliveriesSince(db, orgId, thirtyDaysAgo),
      countDeliveriesSince(db, orgId, oneDayAgo),
    ]);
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

  // Optional AI content moderation — gated by CONTENT_MODERATION_ENABLED env var
  // Returns a 422 with a flag if content looks like spam/phishing/abuse
  if (process.env['CONTENT_MODERATION_ENABLED'] === 'true' && !body.force) {
    try {
      const Anthropic = (await import('@anthropic-ai/sdk')).default;
      const ai = new Anthropic({ apiKey: process.env['ANTHROPIC_API_KEY'] });
      const resp = await ai.messages.create({
        model: aiModel('moderate'),
        max_tokens: aiMaxTokens('moderate'),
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

  const refusal = await refuseUnlessApprover(c, id);
  if (refusal) return refusal;

  try {
    const result = await castApprovalVote(db, id, orgId, { approverId: userId, vote: 'approved' });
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
      const submitter = ann.createdBy !== userId ? await getUserContact(db, orgId, ann.createdBy) : null;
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

  const refusal = await refuseUnlessApprover(c, id);
  if (refusal) return refusal;

  try {
    const result = await castApprovalVote(db, id, orgId, { approverId: userId, vote: 'rejected', note });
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
        getUserContact(db, orgId, ann.createdBy),
        getUserContact(db, orgId, userId),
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

    const votes = await listApprovalVotes(db, orgId, id);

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

  const ann = await getAnnouncement(db, id, orgId);
  if (!ann) return c.json({ error: 'Not found' }, 404);
  if (!(await mayOperate(c, ann.spaceId))) return c.json(NOT_OPERATOR, 403);

  try {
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
    const mayRetry = await canOperateSpace(db, c.get('userId'), c.get('orgRole'), announcement.spaceId);
    return c.json({
      delivery: rows.map((r) => ({
        ...r,
        canRetry: mayRetry && RETRIABLE_STATUSES.includes(r.status) && r.channel.platform !== 'sms',
      })),
    });
  } catch {
    return c.json({ error: 'Failed to load delivery status' }, 500);
  }
});

const RETRY_REFUSALS: Record<Exclude<RetryOutcome, 'queued'>, { status: 403 | 404 | 409 | 500; error: string }> = {
  not_found: { status: 404, error: 'Not found' },
  forbidden: { status: 403, error: 'You need to be an operator in this space to retry a send.' },
  sms: { status: 409, error: 'Use Retry on the SMS banner.' },
  not_failed: { status: 409, error: 'Only a failed send can be retried.' },
  queue_failed: { status: 500, error: 'Could not retry this send. Try again.' },
};

announcementsRoute.post(
  '/:id/deliveries/:channelId/retry',
  zValidator('param', z.object({ id: z.string().uuid(), channelId: z.string().uuid() })),
  async (c) => {
    const { id, channelId } = c.req.valid('param');
    const outcome = await retryDelivery(getDb(), {
      orgId: c.get('orgId'),
      userId: c.get('userId'),
      orgRole: c.get('orgRole'),
      announcementId: id,
      channelId,
    });
    if (outcome === 'queued') return c.json({ retried: true }, 202);
    const refusal = RETRY_REFUSALS[outcome];
    return c.json({ error: refusal.error }, refusal.status);
  },
);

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
    const clicks = await listLinkClicksForAnnouncement(db, orgId, id);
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

    const versions = await listVersions(db, orgId, id);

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

  const version = await saveVersion(db, orgId, {
    announcementId: id,
    source: announcement.source,
    savedBy: userId,
    saveType,
  });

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

  const snap = await getVersion(db, orgId, id, versionNum);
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
  if (!(await mayOperate(c, announcement.spaceId))) return c.json(NOT_OPERATOR, 403);
  if (announcement.status !== 'sent') {
    return c.json({ error: 'Corrections can only be submitted for sent announcements' }, 400);
  }

  const correction = await createCorrection(db, {
    orgId,
    announcementId: id,
    correctedSource,
    correctionType,
    correctedBy: userId,
  });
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
    const acks = await listAnnouncementAcks(db, orgId, id);

    return c.json({ acks });
  } catch {
    return c.json({ error: 'Failed to load acknowledgments' }, 500);
  }
});

type PendingAck = Awaited<ReturnType<typeof listPendingAcksWithPartner>>[number];

function reminderEmail(row: PendingAck, resendKey: string): Promise<Response> | null {
  const meta = (row.partnerMeta ?? {}) as Record<string, unknown>;
  const contactEmail = meta['contactEmail'];
  if (!row.ackToken || typeof contactEmail !== 'string') return null;
  const appUrl = process.env['APP_URL'] ?? 'https://app.channelops.io';
  return fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env['EMAIL_FROM'] ?? 'ChannelOps <noreply@channelops.io>',
      to: contactEmail,
      subject: 'Reminder: your confirmation is needed',
      text: `Hi ${row.partnerName},\n\nThis is a reminder that your confirmation is needed.\n\nClick here to confirm: ${appUrl}/ack/${row.ackToken}\n\nIf you need more time, visit: ${appUrl}/ack/extend?token=${row.ackToken}`,
    }),
  });
}

async function sendAckReminders(pending: PendingAck[], resendKey: string): Promise<number> {
  let sent = 0;
  for (const row of pending) {
    try {
      const request = reminderEmail(row, resendKey);
      if (!request) continue;
      await request;
      sent++;
    } catch {
      // one partner failing does not stop the rest
    }
  }
  return sent;
}

// POST /announcements/:id/acks/remind — send reminder to unacked partners
announcementsRoute.post('/:id/acks/remind', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const announcement = await getAnnouncement(db, id, orgId);
  if (!announcement) return c.json({ error: 'Not found' }, 404);
  if (!(await mayOperate(c, announcement.spaceId))) return c.json(NOT_OPERATOR, 403);

  const pending = await listPendingAcksWithPartner(db, orgId, id);
  const resendKey = process.env['RESEND_API_KEY'];
  const sent = resendKey ? await sendAckReminders(pending, resendKey) : 0;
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
  if (!(await mayOperate(c, announcement.spaceId))) return c.json(NOT_OPERATOR, 403);

  // Get all failed delivery rows with channel info
  const failedRows = await listFailedDeliveries(db, orgId, id);

  // Filter to SMS channels using the credits path (no BYOK accountSid)
  const toRetry: Array<{ channelId: string; platformConnectionId: string }> = [];
  for (const row of failedRows) {
    const ch = (row as unknown as { channel: { platform: string; platformConnectionId: string } }).channel;
    if (ch?.platform !== 'sms') continue;
    const conn = await getPlatformConnection(db, ch.platformConnectionId, orgId);
    const meta = conn?.meta as Record<string, unknown> | null;
    if (!meta?.['accountSid'])
      toRetry.push({ channelId: row.channelId, platformConnectionId: ch.platformConnectionId });
  }

  if (toRetry.length === 0) return c.json({ retried: 0 });

  // Credit check
  const balance = await getCreditBalance(db, 'sms', orgId);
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
    await resetDeliveryToPending(db, orgId, id, channelId);
  }

  return c.json({ retried: toRetry.length });
});
