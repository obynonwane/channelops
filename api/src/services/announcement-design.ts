import type { Db } from '../db/index.js';
import type { Caller } from '../lib/space-access.js';
import { getVariants, upsertVariant } from '../repositories/announcements.js';
import { listLangVariants } from '../repositories/lang-variants.js';
import { messageWithBlocksAsText } from './email-design/blocks.js';
import { formatFixed } from './format-fixed.js';
import type { Platform } from '../types/index.js';
import { assertEmailFits, buildShells, readSnapshot } from './email-design/shells.js';
import { designContentSchema, signatureSchema, type EmailDesignSnapshot } from './email-design/schema.js';
import { visibleDesign } from './email-designs.js';

export const DESIGN_NOT_FOUND = 'That design was not found in this Space.';
export const SIGN_OFF_NEEDS_DESIGN = 'Choose a design before adding a sign-off.';

type Choice = { emailDesign: EmailDesignSnapshot | null; emailDesignId?: string | null };
type Picked = { ok: true; value: Choice | null } | { ok: false; error: string };

type Asked = { emailDesignId?: string | null | undefined; emailSignature?: string | null | undefined };

async function pickSaved(
  db: Db,
  caller: Caller,
  announcement: { spaceId: string; emailDesign: unknown },
  asked: { id: string; signature: string | undefined },
): Promise<Picked> {
  const design = await visibleDesign(db, caller, asked.id);
  if (!design || design.spaceId !== announcement.spaceId) return { ok: false, error: DESIGN_NOT_FOUND };
  const signature = asked.signature ?? readSnapshot(announcement.emailDesign)?.signature ?? '';
  const emailDesign = { design: designContentSchema.parse(design.content), signature };
  return { ok: true, value: { emailDesign, emailDesignId: design.id } };
}

function signOffOnly(emailDesign: unknown, signature: string): Picked {
  const current = readSnapshot(emailDesign);
  if (!current) return signature ? { ok: false, error: SIGN_OFF_NEEDS_DESIGN } : { ok: true, value: null };
  return { ok: true, value: { emailDesign: { ...current, signature } } };
}

/**
 * What an announcement keeps of a design: its own copy of the design as it is now plus the sender's sign-off, so
 * editing or deleting the saved design later does not change this email. `null` means nothing was asked for.
 */
export async function chooseDesign(
  db: Db,
  caller: Caller,
  announcement: { spaceId: string; emailDesign: unknown },
  asked: Asked,
): Promise<Picked> {
  const typed = signatureSchema.safeParse(asked.emailSignature ?? '');
  if (!typed.success) return { ok: false, error: typed.error.issues[0]?.message ?? SIGN_OFF_NEEDS_DESIGN };
  const signature = asked.emailSignature === undefined ? undefined : typed.data;
  if (asked.emailDesignId === null) return { ok: true, value: { emailDesign: null, emailDesignId: null } };
  if (asked.emailDesignId !== undefined)
    return pickSaved(db, caller, announcement, { id: asked.emailDesignId, signature });
  if (signature === undefined) return { ok: true, value: null };
  return signOffOnly(announcement.emailDesign, signature);
}

/** The fields a new announcement stores for a chosen design, or none. */
export const savedChoice = (choice: Choice | null) =>
  choice?.emailDesign && choice.emailDesignId
    ? { emailDesign: choice.emailDesign, emailDesignId: choice.emailDesignId }
    : {};

/** Puts the announcement's design into its email Preview, or takes it out when the announcement has none. */
export async function refreshEmailDesign(
  db: Db,
  announcement: { id: string; emailDesign: unknown },
  changed: boolean,
): Promise<void> {
  if (!changed) return;
  const preview = (await getVariants(db, announcement.id)).find((v) => v.platform === 'email');
  if (!preview) return;
  const payload = { ...(preview.payload as Record<string, unknown>) };
  delete payload['design'];
  const snapshot = readSnapshot(announcement.emailDesign);
  if (snapshot) payload['design'] = await buildShells(snapshot);
  await upsertVariant(db, announcement.id, 'email', payload);
}

/** Refuses an email too large to arrive whole, in any language version a partner may receive; nothing to check without a design or an email Preview. */
export async function assertDesignedEmailFits(
  db: Db,
  announcement: { id: string; emailDesign: unknown; title: string; emailSubject: string | null },
) {
  const snapshot = readSnapshot(announcement.emailDesign);
  if (!snapshot) return;
  const preview = (await getVariants(db, announcement.id)).find((v) => v.platform === 'email');
  if (!preview) return;
  const { text } = preview.payload as { text?: string };
  const subject = announcement.emailSubject ?? announcement.title;
  await assertEmailFits(snapshot, { subject, text: text ?? '' });
  const versions = await listLangVariants(db, announcement.id);
  await Promise.all(versions.map((version) => assertEmailFits(snapshot, { subject, text: version.source })));
}

/** Refuses a language version too large for a designed email, when the announcement has a design. */
export async function assertLanguageVersionFits(
  announcement: { emailDesign: unknown; title: string; emailSubject: string | null },
  source: string,
) {
  const snapshot = readSnapshot(announcement.emailDesign);
  if (!snapshot) return;
  await assertEmailFits(snapshot, { subject: announcement.emailSubject ?? announcement.title, text: source });
}

/** The text a platform's Preview is built from: the message, with the design's blocks as text on every platform but email. */
export function sourceFor(platform: Platform, announcement: { source: string; emailDesign: unknown }): string {
  const snapshot = readSnapshot(announcement.emailDesign);
  if (platform === 'email' || !snapshot) return announcement.source;
  return messageWithBlocksAsText(snapshot.design.blocks, announcement.source);
}

/** Rebuilds the other platforms' Previews when the blocks they receive as text changed, so they never keep a removed table. */
async function refreshOtherPreviews(
  db: Db,
  before: { source: string; emailDesign: unknown },
  after: { id: string; title: string; source: string; emailDesign: unknown },
): Promise<void> {
  if (sourceFor('slack', before) === sourceFor('slack', after)) return;
  for (const v of await getVariants(db, after.id)) {
    if (v.platform === 'email') continue;
    await upsertVariant(
      db,
      after.id,
      v.platform as Platform,
      formatFixed(sourceFor(v.platform as Platform, after), v.platform as Platform, after.title).payload,
    );
  }
}

/** After a design choice: the email Preview takes the layout, and the other Previews take the blocks as text. */
export async function refreshDesignPreviews(
  db: Db,
  before: { source: string; emailDesign: unknown },
  after: { id: string; title: string; source: string; emailDesign: unknown },
  changed: boolean,
): Promise<void> {
  if (!changed) return;
  await refreshEmailDesign(db, after, true);
  await refreshOtherPreviews(db, before, after);
}
