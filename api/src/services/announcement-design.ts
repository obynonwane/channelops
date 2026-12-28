import type { Db } from '../db/index.js';
import type { Caller } from '../lib/space-access.js';
import { getVariants, upsertVariant } from '../repositories/announcements.js';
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

/** Refuses an email too large to arrive whole; nothing to check without a design or an email Preview. */
export async function assertDesignedEmailFits(
  db: Db,
  announcement: { id: string; emailDesign: unknown; title: string; emailSubject: string | null },
) {
  const snapshot = readSnapshot(announcement.emailDesign);
  if (!snapshot) return;
  const preview = (await getVariants(db, announcement.id)).find((v) => v.platform === 'email');
  if (!preview) return;
  const { text } = preview.payload as { text?: string };
  await assertEmailFits(snapshot, { subject: announcement.emailSubject ?? announcement.title, text: text ?? '' });
}
