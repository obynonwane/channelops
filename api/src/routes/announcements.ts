import { AiCreditsError } from '../services/ai-credits.js';
import { Hono, type Context } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { mergeFieldsSchema } from '../lib/merge-fields-schema.js';
import { moderationPrompt } from '../lib/moderation-prompt.js';
import { announcementFor } from '../lib/announcement-access.js';
import { getDb } from '../database.js';
import { correctionQueue } from '../queues.js';
import { orgContext } from '../middleware/org-context.js';
import { logActivity } from '../services/activity.js';
import { emailConfigured, sendEmail } from '../services/mailer.js';
import { announcementApprovedEmail, announcementRejectedEmail } from '../services/email-templates.js';
import { getAppName, getLogoUrl, getSystemSetting } from '../repositories/system-settings.js';
import {
  createDraft,
  formatAnnouncement,
  testSendAnnouncement,
  improveAnnouncement,
  setPreviewText,
  submitAnnouncement,
  castApprovalVote,
  rejectAnnouncement,
  cancelAnnouncement,
  unscheduleAnnouncement,
  NOT_SCHEDULED,
  recordMessageChange,
} from '../services/announcement.js';
import { chooseDesign, refreshDesignPreviews, savedChoice } from '../services/announcement-design.js';
import {
  deleteDraftAnnouncement,
  getAnnouncement,
  getVariants,
  updateAnnouncementStatus,
  updateAnnouncement,
  findRecentlySentWithTitle,
} from '../repositories/announcements.js';
import { countDeliveriesSince, getDeliveryStatus, RETRIABLE_STATUSES } from '../repositories/delivery.js';
import { getVersion, listVersions, saveVersion } from '../repositories/announcement-versions.js';
import { listApprovalVotes } from '../repositories/approval-votes.js';
import { createCorrection } from '../repositories/corrections.js';
import { listLinkClicksForAnnouncement } from '../repositories/link-clicks.js';
import { listPendingAcksWithPartner } from '../repositories/ack.js';
import { listAcksWithPeople } from '../services/ack-people.js';
import { getSpace } from '../repositories/spaces.js';
import { sendAckReminders } from '../services/ack-reminders.js';
import { retryDelivery, type RetryOutcome } from '../services/delivery-retry.js';
import { retrySmsDeliveries } from '../services/sms-retry.js';
import { READ_ONLY_MESSAGE, readOnlyMessage, sendFailure } from '../services/can-send.js';
import { findEmailDomainById } from '../repositories/org-email-domains.js';
import {
  callerOf,
  type Caller,
  canApproveInSpace,
  canDraftInSpace,
  canManageSpace,
  canSeeSpace,
  canOperateSpace,
  resolveSpaceScope,
} from '../lib/space-access.js';
import { FOREIGN_ATTACHMENT_MESSAGE, hasForeignAttachment } from '../lib/object-storage.js';
import { linkWarnings } from '../lib/link-warnings.js';
import { addressesOf, attachmentChange, attachmentInputs } from '../services/announcement-attachments.js';
import { BAD_CURSOR_MESSAGE, pageQuery, searchQuery } from '../lib/paging.js';
import { announcementsPage } from '../services/announcement-list.js';
import { applyRecipientChoice } from '../services/announcement-recipients.js';
import { checkViaChoice } from '../services/via-connections.js';
import { checkCampaignFor, setAnnouncementCampaign } from '../services/campaign-links.js';
import { getAnnouncementCampaign } from '../repositories/campaigns.js';
import { getUserContact } from '../repositories/users.js';
import type { HonoEnv } from '../hono-types.js';
import { PLATFORMS } from '../types/index.js';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';

export const announcementsRoute = new Hono<HonoEnv>();

const NOT_OPERATOR = { error: 'You need to be an operator in this space to do this.' };
const NOT_DRAFTER = { error: 'You need to be able to write drafts in this space to do this.' };
const NOT_SPACE_ADMIN = { error: 'You need to be an admin of this space to do this.' };

async function mayApprove(c: Context<HonoEnv>, spaceId: string): Promise<boolean> {
  const space = await getSpace(getDb(), spaceId, c.get('orgId'));
  if (!space) return false;
  return canApproveInSpace(getDb(), c.get('userId'), c.get('orgRole'), space);
}

async function refuseUnlessApprover(c: Context<HonoEnv>, id: string): Promise<Response | null> {
  const seen = await announcementFor(c, id, false);
  if (seen.response) return seen.response;
  const { announcement } = seen;
  if (!(await mayApprove(c, announcement.spaceId))) return c.json(NOT_SPACE_ADMIN, 403);
  return null;
}

async function refuseApproval(c: Context<HonoEnv>, id: string): Promise<Response | null> {
  const refusal = await refuseUnlessApprover(c, id);
  if (refusal) return refusal;
  const announcement = await getAnnouncement(getDb(), id, c.get('orgId'));
  if (announcement?.createdBy === c.get('userId') && !(await mayManage(c, announcement.spaceId))) {
    return c.json({ error: 'You cannot approve your own announcement. Ask another approver to approve it.' }, 403);
  }
  const blocked = await readOnlyMessage(getDb(), c.get('orgId'));
  return blocked ? c.json({ error: blocked }, 402) : null;
}

function mayManage(c: Context<HonoEnv>, spaceId: string): Promise<boolean> {
  return canManageSpace(getDb(), c.get('userId'), c.get('orgRole'), spaceId);
}

function mayOperate(c: Context<HonoEnv>, spaceId: string): Promise<boolean> {
  return canOperateSpace(getDb(), c.get('userId'), c.get('orgRole'), spaceId);
}

announcementsRoute.use(orgContext);

const viaSchema = z.record(z.string(), z.string().uuid());

const attachmentUrl = z.string().url();
const attachmentChoice = z.object({ url: attachmentUrl, voice: z.boolean().optional() });

const createSchema = z.object({
  spaceId: z.string().uuid(),
  title: z.string().min(1).max(200),
  source: z.string().min(1),
  sendAt: z.string().datetime().optional(),
  emailSubject: z.string().max(200).optional(),
  emailDomainId: z.string().uuid().optional(),
  emailDesignId: z.string().uuid().optional(),
  emailSignature: z.string().max(1000).optional(),
  attachmentUrls: z.array(attachmentUrl).max(5).optional(),
  attachments: z.array(attachmentChoice).max(5).optional(),
  campaignId: z.string().uuid().optional(),
  viaConnections: viaSchema.optional(),
  mergeFields: mergeFieldsSchema.optional(),
});

async function callerRefusal(
  db: ReturnType<typeof getDb>,
  drafter: Caller,
  choice: { spaceId: string; campaignId?: string | null | undefined },
) {
  if (!(await canSeeSpace(db, drafter, choice.spaceId))) return { error: 'Space not found', status: 404 as const };
  if (!(await canDraftInSpace(db, drafter.userId, drafter.orgRole, choice.spaceId))) {
    return { error: NOT_DRAFTER.error, status: 403 as const };
  }
  if (choice.campaignId === undefined) return null;
  const mayLink = await canOperateSpace(db, drafter.userId, drafter.orgRole, choice.spaceId);
  return mayLink ? null : { error: NOT_OPERATOR.error, status: 403 as const };
}

async function draftRefusal(
  db: ReturnType<typeof getDb>,
  orgId: string,
  choice: {
    spaceId: string;
    campaignId?: string | null | undefined;
    viaConnections?: Record<string, string> | undefined;
    attachmentUrls?: string[] | undefined;
    keepAttachments?: string[] | null | undefined;
    drafter: Caller;
  },
) {
  const refusedCaller = await callerRefusal(db, choice.drafter, choice);
  if (refusedCaller) return refusedCaller;
  if (hasForeignAttachment(choice.attachmentUrls, orgId, choice.keepAttachments)) {
    return { error: FOREIGN_ATTACHMENT_MESSAGE, status: 400 as const };
  }
  const wrongBot = await checkViaChoice(db, orgId, choice.viaConnections);
  if (wrongBot) return { error: wrongBot, status: 400 as const };
  return choice.campaignId ? checkCampaignFor(db, choice.drafter, choice.spaceId, choice.campaignId) : null;
}

function emailChoices(
  chosen: { emailSubject: string | undefined; emailDomainId: string | undefined },
  design: Parameters<typeof savedChoice>[0],
) {
  return {
    ...(chosen.emailSubject && { emailSubject: chosen.emailSubject }),
    ...(chosen.emailDomainId && { emailDomainId: chosen.emailDomainId }),
    ...savedChoice(design),
  };
}

// Create a draft.
announcementsRoute.post('/', zValidator('json', createSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const {
    spaceId,
    title,
    source,
    sendAt,
    emailSubject,
    emailDomainId,
    emailDesignId,
    emailSignature,
    attachmentUrls,
    attachments,
    campaignId,
    viaConnections,
    mergeFields,
  } = c.req.valid('json');
  const db = getDb();
  const inputs = attachmentInputs({ attachmentUrls, attachments });

  const refused = await draftRefusal(db, orgId, {
    spaceId,
    campaignId,
    viaConnections,
    attachmentUrls: addressesOf(inputs),
    drafter: callerOf(c),
  });
  if (refused) return c.json({ error: refused.error }, refused.status);
  const change = await attachmentChange(inputs);
  if (change.error) return c.json({ error: change.error }, 400);
  const design = await chooseDesign(db, callerOf(c), { spaceId, emailDesign: null }, { emailDesignId, emailSignature });
  if (!design.ok) return c.json({ error: design.error }, 400);

  try {
    const announcement = await createDraft(db, {
      orgId,
      spaceId,
      title,
      source,
      createdBy: userId,
      ...(sendAt && { sendAt: new Date(sendAt) }),
      ...emailChoices({ emailSubject, emailDomainId }, design.value),
      ...change.values,
      viaConnections,
      ...(mergeFields && { mergeFields }),
    });
    if (campaignId) await setAnnouncementCampaign(db, orgId, announcement.id, campaignId);
    await logActivity(db, {
      orgId,
      actorId: userId,
      action: 'announcement.created',
      spaceId,
      targetType: 'announcement',
      targetId: announcement.id,
      metadata: { title },
    });
    return c.json({ announcement, warnings: linkWarnings(source) }, 201);
  } catch {
    return c.json({ error: 'Failed to create announcement' }, 500);
  }
});

const ANNOUNCEMENT_STATUSES = [
  'draft',
  'pending_approval',
  'scheduled',
  'sending',
  'sent',
  'failed',
  'cancelled',
] as const;

const listQuery = pageQuery.extend({
  spaceId: z.string().optional(),
  q: searchQuery,
  status: z.enum(ANNOUNCEMENT_STATUSES).optional(),
});

// List announcements, one page at a time. Newest first.
announcementsRoute.get('/', zValidator('query', listQuery), async (c) => {
  const { spaceId, q, status, limit, cursor } = c.req.valid('query');
  const db = getDb();
  try {
    const scope = await resolveSpaceScope(db, callerOf(c), spaceId);
    if (scope === undefined) return c.json({ error: 'Space not found' }, 404);
    const page = await announcementsPage(db, c.get('orgId'), { q, status, scope }, { limit, cursor });
    if (page === 'bad_cursor') return c.json({ error: BAD_CURSOR_MESSAGE }, 400);
    return c.json(page);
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
    const seen = await announcementFor(c, id, false);
    if (seen.response) return seen.response;
    const { announcement } = seen;
    const canDraft = await canDraftInSpace(db, c.get('userId'), c.get('orgRole'), announcement.spaceId);
    const campaign = await getAnnouncementCampaign(db, orgId, id);
    return c.json({
      announcement: { ...announcement, canOperate: await mayOperate(c, announcement.spaceId), canDraft, campaign },
    });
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
  emailDomainId: z.string().uuid().nullable().optional(),
  emailDesignId: z.string().uuid().nullable().optional(),
  emailSignature: z.string().max(1000).nullable().optional(),
  attachmentUrls: z.array(attachmentUrl).max(5).optional(),
  attachments: z.array(attachmentChoice).max(5).optional(),
  requestAck: z.boolean().optional(),
  ackDeadlineAt: z.string().datetime().nullable().optional(),
  audienceMode: z.enum(['all', 'audiences', 'channels']).optional(),
  audienceIds: z.array(z.string().uuid()).max(500).optional(),
  channelIds: z.array(z.string().uuid()).max(5000).optional(),
  campaignId: z.string().uuid().nullable().optional(),
  viaConnections: viaSchema.optional(),
  mergeFields: mergeFieldsSchema.optional(),
});

type DraftUpdate = z.infer<typeof updateSchema>;

async function setCampaignWhenGiven(
  db: ReturnType<typeof getDb>,
  orgId: string,
  id: string,
  campaignId: string | null | undefined,
): Promise<void> {
  if (campaignId !== undefined) await setAnnouncementCampaign(db, orgId, id, campaignId);
}

function draftChanges(body: DraftUpdate) {
  return {
    ...(body.sendAt !== undefined && { sendAt: body.sendAt ? new Date(body.sendAt) : null }),
    ...(body.source !== undefined && { source: body.source }),
    ...(body.title !== undefined && { title: body.title }),
    ...(body.trackLinks !== undefined && { trackLinks: body.trackLinks }),
    ...(body.localTimeSend !== undefined && { localTimeSend: body.localTimeSend }),
    ...(body.emailSubject !== undefined && { emailSubject: body.emailSubject }),
    ...(body.emailDomainId !== undefined && { emailDomainId: body.emailDomainId }),
    ...(body.attachmentUrls !== undefined && { attachmentUrls: body.attachmentUrls }),
    ...(body.requestAck !== undefined && { requestAck: body.requestAck }),
    ...(body.viaConnections !== undefined && { viaConnections: body.viaConnections }),
    ...(body.mergeFields !== undefined && { mergeFields: body.mergeFields }),
    ...(body.ackDeadlineAt !== undefined && {
      ackDeadlineAt: body.ackDeadlineAt ? new Date(body.ackDeadlineAt) : null,
    }),
  };
}

// Update draft fields before submitting. Auto-saves a version when source changes.
announcementsRoute.patch('/:id', zValidator('json', updateSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const body = c.req.valid('json');
  const db = getDb();

  const seen = await announcementFor(c, id, false);
  if (seen.response) return seen.response;
  const { announcement } = seen;
  if (announcement.status !== 'draft') {
    return c.json({ error: 'Can only update draft announcements' }, 400);
  }
  if (!(await canDraftInSpace(db, userId, c.get('orgRole'), announcement.spaceId))) return c.json(NOT_DRAFTER, 403);

  if (body.emailDomainId && !(await findEmailDomainById(db, orgId, body.emailDomainId))) {
    return c.json({ error: 'Email sender not found' }, 400);
  }
  const inputs = attachmentInputs(body);
  const wrong = await draftRefusal(db, orgId, {
    spaceId: announcement.spaceId,
    ...body,
    attachmentUrls: addressesOf(inputs),
    keepAttachments: announcement.attachmentUrls,
    drafter: callerOf(c),
  });
  if (wrong) return c.json({ error: wrong.error }, wrong.status);
  const change = await attachmentChange(inputs, announcement.attachments);
  if (change.error) return c.json({ error: change.error }, 400);
  const refused = await applyRecipientChoice(db, orgId, announcement, body);
  if (refused) return c.json({ error: refused }, 400);

  const design = await chooseDesign(db, callerOf(c), announcement, body);
  if (!design.ok) return c.json({ error: design.error }, 400);

  await recordMessageChange(db, { orgId, userId, announcement, ...body });

  const updated = await updateAnnouncement(db, id, orgId, {
    ...draftChanges(body),
    ...change.values,
    ...design.value,
  });
  await refreshDesignPreviews(db, announcement, updated, design.value !== null);
  await setCampaignWhenGiven(db, orgId, id, body.campaignId);
  await logActivity(db, {
    orgId,
    actorId: userId,
    action: 'announcement.updated',
    spaceId: announcement.spaceId,
    targetType: 'announcement',
    targetId: id,
    metadata: { title: announcement.title },
  });
  return c.json({ announcement: updated, warnings: linkWarnings(updated.source) });
});

// Delete a draft. A sent or scheduled announcement is kept for its history.
announcementsRoute.delete('/:id', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();
  const seen = await announcementFor(c, id, false);
  if (seen.response) return seen.response;
  const { announcement } = seen;
  if (!(await canDraftInSpace(db, c.get('userId'), c.get('orgRole'), announcement.spaceId))) {
    return c.json(NOT_DRAFTER, 403);
  }
  if (!(await deleteDraftAnnouncement(db, id, orgId))) return c.json({ error: 'Only a draft can be deleted.' }, 400);
  await logActivity(db, {
    orgId,
    actorId: c.get('userId'),
    action: 'announcement.deleted',
    spaceId: announcement.spaceId,
    targetType: 'announcement',
    targetId: id,
    metadata: { title: announcement.title },
  });
  return c.json({ ok: true });
});

// Format — one Preview per platform from the customer's own text, by fixed rules (no AI).
announcementsRoute.post('/:id/format', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();
  const found = await draftingAnnouncement(c);
  if (found.response) return found.response;

  try {
    const result = await formatAnnouncement(db, id, orgId);
    return c.json(result);
  } catch (err) {
    if (err instanceof AiCreditsError) return c.json({ error: err.message }, 402);
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
  }
});

async function draftingAnnouncement(c: Context<HonoEnv>) {
  const db = getDb();
  const announcement = await getAnnouncement(db, c.req.param('id') ?? '', c.get('orgId'));
  if (!announcement || !(await canSeeSpace(db, callerOf(c), announcement.spaceId))) {
    return { response: c.json({ error: 'Not found' }, 404) };
  }
  if (!(await canDraftInSpace(db, c.get('userId'), c.get('orgRole'), announcement.spaceId))) {
    return { response: c.json(NOT_DRAFTER, 403) };
  }
  return { announcement };
}

// Improve — the AI's version of the message per platform. Nothing is saved.
announcementsRoute.post('/:id/improve', async (c) => {
  const found = await draftingAnnouncement(c);
  if (found.response) return found.response;
  try {
    return c.json(await improveAnnouncement(getDb(), c.req.param('id'), c.get('orgId')));
  } catch (err) {
    if (err instanceof AiCreditsError) return c.json({ error: err.message }, 402);
    return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
  }
});

const previewTextSchema = z.object({ text: z.string().min(1).max(20000) });
const previewPlatformSchema = z.enum(PLATFORMS);

// Use this text as one platform's Preview (how the improved version is chosen).
announcementsRoute.put('/:id/variants/:platform', zValidator('json', previewTextSchema), async (c) => {
  const platform = previewPlatformSchema.safeParse(c.req.param('platform'));
  if (!platform.success) return c.json({ error: 'There is no preview for that platform' }, 404);
  const found = await draftingAnnouncement(c);
  if (found.response) return found.response;
  try {
    await setPreviewText(getDb(), c.req.param('id'), c.get('orgId'), platform.data, c.req.valid('json').text);
    return c.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: message }, message === 'There is no preview for that platform' ? 404 : 400);
  }
});

// Send to test channels (immediate, status unchanged).
announcementsRoute.post('/:id/test', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const seen = await announcementFor(c, id, false);
  if (seen.response) return seen.response;
  const { announcement } = seen;
  if (!(await mayOperate(c, announcement.spaceId))) return c.json(NOT_OPERATOR, 403);

  try {
    const result = await testSendAnnouncement(db, id, orgId);
    return c.json(result);
  } catch (err) {
    const failure = sendFailure(err);
    return c.json(failure.body, failure.status);
  }
});

// Submit for approval (or send immediately if approval_mode is off).
const submitSchema = z.object({
  sendAt: z.string().datetime().optional(),
  urgent: z.boolean().optional(),
  escalationTimeoutHours: z.number().int().min(1).max(720).optional(),
  escalationAction: z.enum(['expire', 'auto_approve', 'escalate']).optional(),
});

/** Fewer deliveries than this in 24 hours is never unusual enough to stop a send. */
const VOLUME_WARNING_FLOOR = 10;

const submitSchemaFull = submitSchema.extend({
  force: z.boolean().optional(),
  forApproval: z.boolean().optional(),
  confirm: z.array(z.enum(['duplicate', 'volume'])).optional(),
});

announcementsRoute.post('/:id/submit', zValidator('json', submitSchemaFull), async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();
  const body = c.req.valid('json');

  const seen = await announcementFor(c, id, false);
  if (seen.response) return seen.response;
  const { announcement } = seen;
  const space = await getSpace(db, announcement.spaceId, orgId);
  const viaApproval = (space?.approvalMode ?? false) || body.forApproval === true;
  const allowed = space?.approvalMode
    ? await canDraftInSpace(db, c.get('userId'), c.get('orgRole'), announcement.spaceId)
    : await mayOperate(c, announcement.spaceId);
  if (!allowed) return c.json(NOT_OPERATOR, 403);
  const blocked = viaApproval ? null : await readOnlyMessage(db, orgId);
  if (blocked) return c.json({ error: blocked }, 402);

  // Duplicate send guard — warn if same title was sent in the last 30 minutes
  if (!body.force && !body.confirm?.includes('duplicate')) {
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
  if (!body.force && !body.confirm?.includes('volume')) {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [thirtyDayTotal, dayTotal] = await Promise.all([
      countDeliveriesSince(db, orgId, thirtyDaysAgo),
      countDeliveriesSince(db, orgId, oneDayAgo),
    ]);
    const dailyAvg = thirtyDayTotal / 30;

    if (dailyAvg > 0 && dayTotal >= VOLUME_WARNING_FLOOR && dayTotal > dailyAvg * 3) {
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
            content: moderationPrompt(announcement.source, announcement.mergeFields),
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
    const submitOpts: {
      urgent?: boolean;
      escalationTimeoutHours?: number;
      escalationAction?: string;
      sentBy?: string;
    } = {
      sentBy: c.get('userId'),
    };
    if (body.urgent !== undefined) submitOpts.urgent = body.urgent;
    if (body.escalationTimeoutHours !== undefined) submitOpts.escalationTimeoutHours = body.escalationTimeoutHours;
    if (body.escalationAction !== undefined) submitOpts.escalationAction = body.escalationAction;
    const result = await submitAnnouncement(db, id, orgId, viaApproval, submitOpts);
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
    const failure = sendFailure(err);
    return c.json(failure.body, failure.status);
  }
});

// Approve a pending_approval announcement (quorum-aware).
announcementsRoute.post('/:id/approve', async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const db = getDb();

  const refusal = await refuseApproval(c, id);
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
    const failure = sendFailure(err);
    return c.json(failure.body, failure.status);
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
    const seen = await announcementFor(c, id, false);
    if (seen.response) return seen.response;

    const votes = await listApprovalVotes(db, orgId, id);

    return c.json({ votes });
  } catch {
    return c.json({ error: 'Failed to load votes' }, 500);
  }
});

async function changeScheduled(
  c: Context<HonoEnv>,
  change: { run: typeof cancelAnnouncement; action: string; status: 'cancelled' | 'draft' },
) {
  const orgId = c.get('orgId');
  const id = c.req.param('id') ?? '';
  const db = getDb();

  const seen = await announcementFor(c, id, false);
  if (seen.response) return seen.response;
  const { announcement: ann } = seen;
  if (!(await mayOperate(c, ann.spaceId))) return c.json(NOT_OPERATOR, 403);

  try {
    await change.run(db, id, orgId);
    await logActivity(db, {
      orgId,
      actorId: c.get('userId'),
      action: change.action,
      spaceId: ann.spaceId,
      targetType: 'announcement',
      targetId: id,
      metadata: { title: ann.title },
    });
    return c.json({ status: change.status });
  } catch (err) {
    if (err instanceof Error && err.message === NOT_SCHEDULED) return c.json({ error: NOT_SCHEDULED }, 400);
    console.error('Could not change the scheduled announcement', id, err);
    return c.json({ error: 'Something went wrong. Please try again.' }, 500);
  }
}

// Cancel a scheduled announcement.
announcementsRoute.post('/:id/cancel', (c) =>
  changeScheduled(c, { run: cancelAnnouncement, action: 'announcement.cancelled', status: 'cancelled' }),
);

// Take a scheduled announcement back to a draft so it can be changed.
announcementsRoute.post('/:id/unschedule', (c) =>
  changeScheduled(c, { run: unscheduleAnnouncement, action: 'announcement.unscheduled', status: 'draft' }),
);

// Get delivery status per channel.
announcementsRoute.get('/:id/delivery', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  try {
    const seen = await announcementFor(c, id, false);
    if (seen.response) return seen.response;
    const { announcement } = seen;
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

const RETRY_REFUSALS: Record<
  Exclude<RetryOutcome, 'queued'>,
  { status: 402 | 403 | 404 | 409 | 500; error: string }
> = {
  not_found: { status: 404, error: 'Not found' },
  forbidden: { status: 403, error: 'You need to be an operator in this space to retry a send.' },
  read_only: { status: 402, error: READ_ONLY_MESSAGE },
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

/** The stored layout of an email is for the worker; the screens only need the text. */
function withoutLayout<T extends { payload: unknown }>(row: T): T {
  const { design: _layout, ...payload } = row.payload as Record<string, unknown>;
  return { ...row, payload };
}

// Get formatted variants per platform.
announcementsRoute.get('/:id/variants', async (c) => {
  const id = c.req.param('id');
  const db = getDb();

  try {
    const seen = await announcementFor(c, id, false);
    if (seen.response) return seen.response;
    const rows = await getVariants(db, id);
    return c.json({ variants: rows.map(withoutLayout) });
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
    const seen = await announcementFor(c, id, false);
    if (seen.response) return seen.response;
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
    if (!announcement || !(await canSeeSpace(db, callerOf(c), announcement.spaceId))) {
      return c.json({ error: 'Not found' }, 404);
    }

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

  const found = await draftingAnnouncement(c);
  if (found.response) return found.response;
  const { announcement } = found;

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

  const found = await draftingAnnouncement(c);
  if (found.response) return found.response;
  const { announcement } = found;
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
  correctedTitle: z
    .string()
    .trim()
    .min(1, 'Enter a title, or leave it as it is.')
    .max(200, 'A title can be at most 200 characters.')
    .refine((t) => !t.includes('{{'), 'A corrected title cannot contain per-partner variables.')
    .optional(),
  correctionType: z.enum(['edit', 'follow_up', 'both']).optional().default('both'),
});

// POST /announcements/:id/correct — submit a correction for a sent announcement
announcementsRoute.post('/:id/correct', zValidator('json', correctionSchema), async (c) => {
  const orgId = c.get('orgId');
  const userId = c.get('userId');
  const id = c.req.param('id');
  const { correctedSource, correctedTitle, correctionType } = c.req.valid('json');
  const db = getDb();

  const seen = await announcementFor(c, id, false);
  if (seen.response) return seen.response;
  const { announcement } = seen;
  if (!(await mayOperate(c, announcement.spaceId))) return c.json(NOT_OPERATOR, 403);
  if (announcement.status !== 'sent') {
    return c.json({ error: 'Corrections can only be submitted for sent announcements' }, 400);
  }
  const blocked = await readOnlyMessage(db, orgId);
  if (blocked) return c.json({ error: blocked }, 402);
  if (correctedTitle && announcement.title.includes('{{')) {
    return c.json({ error: 'This title has per-partner variables, so it cannot be changed here.' }, 400);
  }

  const correction = await createCorrection(db, {
    orgId,
    announcementId: id,
    correctedSource,
    correctedTitle,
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
    const seen = await announcementFor(c, id, false);
    if (seen.response) return seen.response;
    const acks = await listAcksWithPeople(db, orgId, id);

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

  const seen = await announcementFor(c, id, false);
  if (seen.response) return seen.response;
  const { announcement } = seen;
  if (!(await mayOperate(c, announcement.spaceId))) return c.json(NOT_OPERATOR, 403);

  const blocked = await readOnlyMessage(db, orgId);
  if (blocked) return c.json({ error: blocked }, 402);
  const pending = await listPendingAcksWithPartner(db, orgId, id);
  const sent = emailConfigured() ? await sendAckReminders(pending) : 0;
  return c.json({ ok: true, pendingCount: pending.length, remindersSent: sent });
});

announcementsRoute.post('/:id/retry-sms-failed', async (c) => {
  const orgId = c.get('orgId');
  const id = c.req.param('id');
  const db = getDb();

  const seen = await announcementFor(c, id, false);
  if (seen.response) return seen.response;
  const { announcement } = seen;
  if (!(await mayOperate(c, announcement.spaceId))) return c.json(NOT_OPERATOR, 403);

  const blocked = await readOnlyMessage(db, orgId);
  if (blocked) return c.json({ error: blocked }, 402);
  const outcome = await retrySmsDeliveries(db, orgId, announcement);
  if ('shortBy' in outcome) {
    const { needed, balance } = outcome.shortBy;
    return c.json(
      {
        error: `Not enough SMS credits: retrying every failed send needs ${needed} and the person paying has ${balance}. Ask an Org Owner or Org Admin to add credits.`,
      },
      402,
    );
  }
  return c.json(outcome);
});
