import { putObject, storageConfigured } from '../../lib/object-storage.js';
import { scanBuffer, scannerConfigured } from '../../lib/virus-scan.js';
import { recordInboundAttachment } from '../../repositories/inbound-email-attachments.js';
import { MAX_ATTACHMENT_BYTES, type EmailProvider, type InboundAttachmentInfo } from '../email-providers/provider.js';
import type { Db } from '../../db/index.js';

const BLOCKED_NAME = /\.(exe|bat|cmd|com|scr|pif|msi|js|jse|vbs|vbe|wsf|ps1|sh|jar|dll|lnk|reg)$/i;

type Inbound = NonNullable<EmailProvider['inbound']>;

type Where = { orgId: string; inboundEmailId: string; providerMessageId: string };

const safeName = (name: string): string => name.replace(/[^a-zA-Z0-9.\-_]/g, '_').slice(0, 200) || 'attachment';

async function keepOne(
  db: Db,
  inbound: Inbound,
  where: Where,
  file: InboundAttachmentInfo,
): Promise<'clean' | 'infected' | 'skipped'> {
  const bytes = await inbound.downloadAttachment(where.providerMessageId, file.id);
  const verdict = await scanBuffer(bytes);
  if (verdict !== 'clean') return verdict === 'infected' ? 'infected' : 'skipped';
  const key = `inbound/${where.orgId}/${where.inboundEmailId}/${file.id}/${safeName(file.filename)}`;
  await putObject(key, bytes, file.contentType);
  await recordInboundAttachment(db, where.orgId, where.inboundEmailId, {
    filename: file.filename,
    contentType: file.contentType,
    size: bytes.length,
    r2Key: key,
    scan: 'clean',
  });
  return 'clean';
}

/**
 * Keeps the files of a received message that are safe. A file is downloaded only when it is not a blocked type, the total
 * stays within the limit, a virus scanner answered clean, and storage is set up. A file that is not kept is recorded as
 * `skipped` (or `infected`) with no stored copy, so the team can see it existed. One file failing never fails the reply.
 */
export async function keepAttachments(
  db: Db,
  inbound: Inbound,
  where: Where,
  files: InboundAttachmentInfo[],
): Promise<void> {
  let total = 0;
  for (const file of files) {
    total += file.size ?? 0;
    const record = (scan: 'infected' | 'skipped') =>
      recordInboundAttachment(db, where.orgId, where.inboundEmailId, {
        filename: file.filename,
        contentType: file.contentType,
        size: file.size ?? 0,
        scan,
      });
    const keepable = !BLOCKED_NAME.test(file.filename) && total <= MAX_ATTACHMENT_BYTES;
    if (!keepable || !scannerConfigured() || !storageConfigured()) {
      await record('skipped');
      continue;
    }
    const outcome = await keepOne(db, inbound, where, file).catch((err: unknown) => {
      console.warn('[inbound-email] attachment not kept:', err instanceof Error ? err.message : err);
      return 'skipped' as const;
    });
    if (outcome !== 'clean') await record(outcome);
  }
}
