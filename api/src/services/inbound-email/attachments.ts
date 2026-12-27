import { deleteObject, putObject, storageConfigured } from '../../lib/object-storage.js';
import { scanBuffer, scannerConfigured } from '../../lib/virus-scan.js';
import {
  readRecordedAttachmentIds,
  recordInboundAttachment,
  type NewInboundAttachment,
} from '../../repositories/inbound-email-attachments.js';
import { MAX_ATTACHMENT_BYTES, type EmailProvider, type InboundAttachmentInfo } from '../email-providers/provider.js';
import type { Db } from '../../db/index.js';

const BLOCKED_NAME = /\.(exe|bat|cmd|com|scr|pif|msi|js|jse|vbs|vbe|wsf|ps1|sh|jar|dll|lnk|reg)$/i;
const MAX_FILES_KEPT = 10;
const MAX_FILES_LISTED = 50;

type Inbound = NonNullable<EmailProvider['inbound']>;

type Where = { orgId: string; inboundEmailId: string; providerMessageId: string };

const safeName = (name: string): string => name.replace(/[^a-zA-Z0-9.\-_]/g, '_').slice(0, 200) || 'attachment';

type Outcome = 'clean' | 'infected' | 'skipped';

async function download(
  inbound: Inbound,
  where: Where,
  file: InboundAttachmentInfo,
  room: number,
): Promise<{ outcome: Outcome; bytes?: Buffer }> {
  const bytes = await inbound.downloadAttachment(where.providerMessageId, file.id);
  if (bytes.length > room) return { outcome: 'skipped' };
  const verdict = await scanBuffer(bytes);
  if (verdict === 'infected') return { outcome: 'infected' };
  return verdict === 'clean' ? { outcome: 'clean', bytes } : { outcome: 'skipped' };
}

async function keepOne(
  db: Db,
  inbound: Inbound,
  where: Where,
  file: InboundAttachmentInfo,
  room: number,
): Promise<{ outcome: Outcome; size: number }> {
  const got = await download(inbound, where, file, room);
  const row = (extra: Partial<NewInboundAttachment>): NewInboundAttachment => ({
    providerAttachmentId: file.id,
    filename: file.filename,
    contentType: file.contentType,
    size: got.bytes?.length ?? file.size ?? 0,
    scan: got.outcome,
    ...extra,
  });
  if (!got.bytes) {
    await recordInboundAttachment(db, where.orgId, where.inboundEmailId, row({}));
    return { outcome: got.outcome, size: 0 };
  }
  const key = `inbound/${where.orgId}/${where.inboundEmailId}/${file.id}/${safeName(file.filename)}`;
  await putObject(key, got.bytes, file.contentType);
  const recorded = await recordInboundAttachment(db, where.orgId, where.inboundEmailId, row({ r2Key: key })).catch(
    async (err: unknown) => {
      await deleteObject(key).catch(() => undefined);
      throw err;
    },
  );
  if (!recorded) await deleteObject(key).catch(() => undefined);
  return { outcome: 'clean', size: got.bytes.length };
}

function canKeep(file: InboundAttachmentInfo, have: { kept: number; room: number }): boolean {
  const declared = file.size ?? 0;
  const allowed = !BLOCKED_NAME.test(file.filename) && have.kept < MAX_FILES_KEPT && declared <= have.room;
  return allowed && scannerConfigured() && storageConfigured();
}

const skippedRow = (file: InboundAttachmentInfo): NewInboundAttachment => ({
  providerAttachmentId: file.id,
  filename: file.filename,
  contentType: file.contentType,
  size: file.size ?? 0,
  scan: 'skipped',
});

/**
 * Keeps the files of a received message that are safe, one row per provider attachment, so running it again for the same
 * message records each file once. A file is downloaded only when it is not a blocked type, fewer than ten files are kept,
 * a virus scanner answered clean, the kept total stays within the limit, and storage is set up. A file that is not kept is
 * recorded as `skipped` (or `infected`) with no stored copy, so the team can see it existed. One file failing never fails
 * the reply.
 */
export async function keepAttachments(
  db: Db,
  inbound: Inbound,
  where: Where,
  files: InboundAttachmentInfo[],
): Promise<void> {
  const done = await readRecordedAttachmentIds(db, where.orgId, where.inboundEmailId);
  let kept = 0;
  let total = 0;
  for (const file of files.slice(0, MAX_FILES_LISTED)) {
    if (done.has(file.id)) continue;
    const keepable = canKeep(file, { kept, room: MAX_ATTACHMENT_BYTES - total });
    const skipped = skippedRow(file);
    try {
      if (!keepable) {
        await recordInboundAttachment(db, where.orgId, where.inboundEmailId, skipped);
        continue;
      }
      const result = await keepOne(db, inbound, where, file, MAX_ATTACHMENT_BYTES - total);
      if (result.outcome === 'clean') {
        kept += 1;
        total += result.size;
      }
    } catch (err: unknown) {
      console.warn('[inbound-email] attachment not kept:', err instanceof Error ? err.message : err);
      await recordInboundAttachment(db, where.orgId, where.inboundEmailId, skipped).catch(() => undefined);
    }
  }
}
