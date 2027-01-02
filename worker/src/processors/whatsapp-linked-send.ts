import { and, eq, inArray } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import {
  announcements,
  channels,
  createDb,
  deliveryLog,
  frequencyLog,
  whatsappLinkedSessions,
  whatsappLinkedTargets,
} from '../db/index.js';
import { chargeMessage, settleFailedSend, type Charge } from '../lib/credit-spend.js';
import { sentUpdate } from '../lib/send-result.js';
import { notifyOrgAdmins } from '../lib/notify-org.js';
import { LinkedSendError, type LinkedWhatsAppEngine } from '../lib/whatsapp-linked/engine.js';
import { LINKED_HOLD_NOTE, type LinkedSendJob } from '../lib/whatsapp-linked/job.js';
import { walKeys } from '../lib/whatsapp-linked/keys.js';
import {
  between,
  checkTurn,
  recordError,
  recordSend,
  extendSendLock,
  recordSuccess,
  releaseSendLock,
  takeSendLock,
} from '../lib/whatsapp-linked/limits.js';
import {
  downloadFile,
  FileProblem,
  limitBytes,
  markPartDone,
  mediaProblem,
  partsDone,
  partsOf,
  preparedFor,
  type Part,
} from '../lib/whatsapp-linked/media.js';
import { previewFor } from '../lib/whatsapp-linked/link-preview.js';
import { readLinkedSettings, type LinkedSettings } from '../lib/whatsapp-linked/settings.js';
import { completeIfDone } from './channel-dispatch.js';

type Db = ReturnType<typeof createDb>;

export type LinkedSendDeps = {
  db: Db;
  redis: Redis;
  engine: LinkedWhatsAppEngine;
  requeue: (job: LinkedSendJob, delayMs: number) => Promise<void>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  environment?: NodeJS.ProcessEnv;
};

const SENDABLE = /@(g\.us|newsletter)$/;

function allowedOutsideProduction(jid: string, env: NodeJS.ProcessEnv): boolean {
  if (env['NODE_ENV'] === 'production') return true;
  const list = (env['ALLOWED_TEST_JIDS'] ?? '')
    .split(',')
    .map((j) => j.trim())
    .filter(Boolean);
  return list.includes(jid);
}

const DELIVERY = (job: LinkedSendJob) =>
  and(eq(deliveryLog.announcementId, job.announcementId), eq(deliveryLog.channelId, job.channelId));

async function finish(db: Db, job: LinkedSendJob, status: 'failed' | 'skipped', error: string): Promise<void> {
  await db.update(deliveryLog).set({ status, error }).where(DELIVERY(job));
}

async function hold(db: Db, job: LinkedSendJob, reason: string): Promise<void> {
  await db
    .update(deliveryLog)
    .set({ status: 'held', error: `${LINKED_HOLD_NOTE}: ${reason}` })
    .where(and(DELIVERY(job), inArray(deliveryLog.status, ['pending', 'held'])));
}

type Setup = {
  announcement: typeof announcements.$inferSelect;
  channel: typeof channels.$inferSelect;
  connectionId: string;
  jid: string;
  warmupUntil: Date | null;
  settings: LinkedSettings;
};

type Target = typeof whatsappLinkedTargets.$inferSelect;

function targetProblem(target: Target | undefined, env: NodeJS.ProcessEnv): string | null {
  if (!target || !SENDABLE.test(target.jid)) return 'Only groups and channels can be sent to, never a single person.';
  if (!target.canPost) return 'This linked number is not allowed to post in that group.';
  if (!allowedOutsideProduction(target.jid, env))
    return 'Blocked: outside production only the test groups on the allow-list can be sent to.';
  return null;
}

/** Everything that decides whether this message may be tried at all; a string is the plain reason it may not. */
async function setupFor(
  db: Db,
  job: LinkedSendJob,
  env: NodeJS.ProcessEnv,
): Promise<Setup | { stop: string; held?: boolean }> {
  const announcement = await db.query.announcements.findFirst({ where: eq(announcements.id, job.announcementId) });
  const channel = await db.query.channels.findFirst({ where: eq(channels.id, job.channelId) });
  if (!announcement || !channel) return { stop: 'This message or channel no longer exists.' };
  const connectionId = channel.platformConnectionId;
  const settings = await readLinkedSettings(db, announcement.orgId);
  if (!settings.enabled) return { stop: 'Sending through a linked phone is switched off.', held: true };
  const [target] = await db.select().from(whatsappLinkedTargets).where(eq(whatsappLinkedTargets.channelId, channel.id));
  const problem = targetProblem(target, env);
  if (problem || !target) return { stop: problem ?? '' };
  const fileProblem = mediaProblem(
    announcement.attachments,
    { name: channel.name, isChannel: target.jid.endsWith('@newsletter') },
    settings,
  );
  if (fileProblem) return { stop: fileProblem };
  const [session] = await db
    .select()
    .from(whatsappLinkedSessions)
    .where(eq(whatsappLinkedSessions.connectionId, connectionId));
  return { announcement, channel, connectionId, jid: target.jid, warmupUntil: session?.warmupUntil ?? null, settings };
}

const WAITING = ['pending', 'held'];

const tooOld = (ann: { sendAt: Date | null; createdAt: Date }, settings: LinkedSettings, now: number): boolean =>
  now - (ann.sendAt ?? ann.createdAt).getTime() > settings.heldMaxDays * 24 * 3600 * 1000;

async function isWaiting(db: Db, job: LinkedSendJob): Promise<boolean> {
  const [row] = await db.select({ status: deliveryLog.status }).from(deliveryLog).where(DELIVERY(job));
  return row !== undefined && WAITING.includes(row.status);
}

/** A test send always goes; a live one only while its delivery still waits, so a repeated job never sends twice. */
const mayRun = async (db: Db, job: LinkedSendJob): Promise<boolean> => job.env === 'test' || isWaiting(db, job);

export async function processLinkedSend(job: LinkedSendJob, deps: LinkedSendDeps): Promise<void> {
  const { db, redis } = deps;
  if (!(await mayRun(db, job))) return;

  const setup = await setupFor(db, job, deps.environment ?? process.env);
  if ('stop' in setup) {
    if (setup.held) return hold(db, job, setup.stop);
    await finish(db, job, 'failed', setup.stop);
    const ann = await db.query.announcements.findFirst({ where: eq(announcements.id, job.announcementId) });
    if (ann) await completeIfDone(db, job, ann);
    return;
  }
  const { announcement, settings } = setup;
  if (tooOld(announcement, settings, (deps.now ?? Date.now)())) {
    const days = settings.heldMaxDays;
    await finish(
      db,
      job,
      'failed',
      `Not sent: it could not go out from the linked WhatsApp number within ${days} days.`,
    );
  } else {
    const keys = walKeys(announcement.orgId, setup.connectionId);
    const token = await takeSendLock(redis, keys, (settings.pauseMaxSeconds + 40) * 1000);
    if (!token) return deps.requeue({ ...job, round: (job.round ?? 0) + 1 }, between(5, 15, deps.random) * 1000);
    try {
      await sendUnderLock(job, { ...setup, keys, token }, deps);
    } finally {
      await releaseSendLock(redis, keys, token);
    }
  }
  await completeIfDone(db, job, announcement);
}

type Locked = Setup & { keys: ReturnType<typeof walKeys>; token: string };

const nowOf = (deps: LinkedSendDeps): number => (deps.now ?? Date.now)();

/** False when the message may go now; true when it was held and put back on the queue for later. */
async function waitOrHold(job: LinkedSendJob, s: Locked, deps: LinkedSendDeps): Promise<boolean> {
  const turn = await checkTurn(deps.redis, s.keys, s.settings, {
    now: nowOf(deps),
    warmupUntil: s.warmupUntil,
    urgent: job.urgent === true,
  });
  if (turn.ok) return false;
  await hold(deps.db, job, turn.reason);
  await deps.requeue({ ...job, round: (job.round ?? 0) + 1 }, turn.retryAfterMs + between(1, 20, deps.random) * 1000);
  return true;
}

async function sendUnderLock(job: LinkedSendJob, s: Locked, deps: LinkedSendDeps): Promise<void> {
  if (!(await mayRun(deps.db, job))) return;
  if (deps.engine.state(s.connectionId) !== 'active') return hold(deps.db, job, NOT_LINKED);
  if (job.env !== 'test' && (await waitOrHold(job, s, deps))) return;
  const progress: Progress = { charge: null, sent: 0, total: 1 };
  try {
    await deliver(job, s, deps, progress);
  } catch (err) {
    await failed(job, s, deps, { progress, err });
  }
}

const NOT_LINKED = 'The linked phone is not connected. Link it again to send.';

type Progress = { charge: Charge | null; sent: number; total: number };

const pause = (job: LinkedSendJob, s: Locked, deps: LinkedSendDeps) =>
  (deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))))(
    between(s.settings.pauseMinSeconds, s.settings.pauseMaxSeconds, deps.random) * 1000,
  );

async function sendPart(job: LinkedSendJob, s: Locked, deps: LinkedSendDeps, part: Part): Promise<string> {
  const { engine, redis } = deps;
  const file = part.index === null ? undefined : s.announcement.attachments[part.index];
  if (!file) {
    const reply = part.id === 'text' && job.replyToMessageId ? { replyToMessageId: job.replyToMessageId } : {};
    const card = s.announcement.attachments.length === 0 ? await previewFor(redis, part.caption) : null;
    const preview = card ? { preview: card } : {};
    return (await engine.send(s.connectionId, { jid: s.jid, text: part.caption, ...reply, ...preview })).messageId;
  }
  const audience = s.jid.endsWith('@newsletter') ? 'channel' : 'group';
  const media = await preparedFor(
    redis,
    s.keys,
    { announcementId: s.announcement.id, url: file.url, audience },
    async () =>
      engine.prepareMedia(
        s.connectionId,
        {
          data: await downloadFile(file, limitBytes(file.kind, s.settings)),
          name: file.name,
          mimeType: file.mimeType,
          kind: file.kind,
        },
        audience,
      ),
  );
  const out = { jid: s.jid, media, ...(part.caption ? { caption: part.caption } : {}) };
  return (await engine.sendPrepared(s.connectionId, out)).messageId;
}

/** Sends the text and each file as its own paced message. A part already sent is skipped, so a retry carries on. */
async function deliver(job: LinkedSendJob, s: Locked, deps: LinkedSendDeps, progress: Progress) {
  const { db, redis } = deps;
  const parts = partsOf(job.text, s.announcement.attachments);
  const done =
    job.env === 'test' ? new Map<string, string>() : await partsDone(redis, s.keys, s.announcement.id, job.channelId);
  progress.total = parts.length;
  progress.sent = done.size;
  if (parts.every((p) => done.has(p.id))) return markSent(db, job, parts, done);
  if (done.size === 0) {
    progress.charge = await chargeMessage(db, {
      send: s.announcement,
      platform: 'whatsapp',
      externalId: s.channel.externalId,
      reference: `send:${job.announcementId}:${job.channelId}${job.env === 'test' ? `:${nowOf(deps)}` : ''}`,
    });
  }
  for (const part of parts.filter((p) => !done.has(p.id))) {
    if (progress.sent > 0 && job.env !== 'test' && (await waitOrHold(job, s, deps))) return;
    await sendOne(job, s, deps, { part, parts, done, progress });
    await pause(job, s, deps);
  }
}

type Step = { part: Part; parts: Part[]; done: Map<string, string>; progress: Progress };

async function sendOne(job: LinkedSendJob, s: Locked, deps: LinkedSendDeps, step: Step): Promise<void> {
  const { part, parts, done, progress } = step;
  const ref = { announcementId: s.announcement.id, channelId: job.channelId, partId: part.id };
  await extendSendLock(deps.redis, s.keys, s.token, (s.settings.pauseMaxSeconds + 40 + PART_SECONDS) * 1000);
  if (s.settings.typingEnabled) await deps.engine.showTyping(s.connectionId, s.jid, between(1000, 2000, deps.random));
  const messageId = await sendPart(job, s, deps, part);
  done.set(part.id, messageId);
  progress.charge = null;
  progress.sent += 1;
  if (job.env !== 'test') await markPartDone(deps.redis, s.keys, { ...ref, messageId });
  const last = progress.sent === progress.total;
  if (last) await markSent(deps.db, job, parts, done);
  await recordAfterSend(job, s, deps, last);
}

/** The longest one part can take: reading the file, uploading it and sending it. */
const PART_SECONDS = 120 + 300 + 60;

async function markSent(db: Db, job: LinkedSendJob, parts: Part[], done: Map<string, string>): Promise<void> {
  const ids = parts.map((p) => done.get(p.id) ?? '').filter(Boolean);
  await db
    .update(deliveryLog)
    .set(sentUpdate(ids[ids.length - 1] ?? '', undefined, ids))
    .where(DELIVERY(job));
}

async function recordAfterSend(job: LinkedSendJob, s: Locked, deps: LinkedSendDeps, lastPart: boolean): Promise<void> {
  try {
    await recordSuccess(deps.redis, s.keys);
    await recordSend(deps.redis, s.keys, s.settings, nowOf(deps), deps.random);
    if (lastPart) await recordPartner(deps.db, job, s);
  } catch (err) {
    console.error('[whatsapp-linked] the message was sent but its counts could not be saved:', err);
  }
}

async function recordPartner(db: Db, job: LinkedSendJob, s: Locked): Promise<void> {
  if (!s.channel.partnerId) return;
  await db.insert(frequencyLog).values({
    orgId: s.announcement.orgId,
    partnerId: s.channel.partnerId,
    announcementId: job.announcementId,
    sentAt: new Date(),
  });
}

function payerToTell(ann: Setup['announcement'], env: string) {
  return ann.sendAt && env === 'live' ? { orgId: ann.orgId, payerUserId: ann.payerUserId ?? ann.createdBy } : undefined;
}

async function tellBreakerOpened(orgId: string, minutes: number): Promise<void> {
  await notifyOrgAdmins(
    orgId,
    'Sending from your linked WhatsApp number is paused',
    `Sending from the linked WhatsApp number was paused for ${minutes} minutes after repeated errors. Messages will wait and go out afterwards. If this keeps happening, check the phone and link it again.`,
    undefined,
    { mandatory: true },
  ).catch((e) => console.error('[whatsapp-linked] could not send the notice:', e));
}

function failureNote(kind: string, progress: Progress): string {
  if (progress.sent > 0) {
    return `Only ${progress.sent} of ${progress.total} messages went out. The rest was not sent, so check the group before sending again.`;
  }
  return kind === 'unconfirmed'
    ? 'WhatsApp did not confirm the message. It may have been delivered, so check the group before sending it again.'
    : 'WhatsApp did not accept the message. It was not sent.';
}

async function failed(
  job: LinkedSendJob,
  s: Locked,
  deps: LinkedSendDeps,
  what: { progress: Progress; err: unknown },
): Promise<void> {
  const { db, redis } = deps;
  const row = {
    announcementId: job.announcementId,
    channelId: job.channelId,
    hold: payerToTell(s.announcement, job.env),
  };
  if (await settleFailedSend(db, what.progress.charge, what.err, row)) return;
  if (what.err instanceof FileProblem) return finish(db, job, 'failed', what.err.message);
  const kind = what.err instanceof LinkedSendError ? what.err.kind : 'other';
  if (kind === 'logged_out' || kind === 'not_connected') {
    if (kind === 'logged_out') {
      await db
        .update(whatsappLinkedSessions)
        .set({ status: 'logged_out', updatedAt: new Date() })
        .where(eq(whatsappLinkedSessions.connectionId, s.connectionId));
    }
    return hold(db, job, NOT_LINKED);
  }
  await finish(db, job, 'failed', failureNote(kind, what.progress));
  if (await recordError(redis, s.keys, s.settings, nowOf(deps))) {
    await tellBreakerOpened(s.announcement.orgId, s.settings.breakerOpenMinutes);
  }
}
