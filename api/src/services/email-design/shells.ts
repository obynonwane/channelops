import { RecipientError } from '../can-send.js';
import { MAX_BYTES, TOO_LARGE_MESSAGE, renderEmail, renderShell } from './render.js';
import { emailDesignSnapshotSchema, type EmailDesignSnapshot } from './schema.js';

type Shell = { html: string; text: string };

/** What an email variant stores for its design: the layout with markers, one without and one with the confirmation button. */
export type EmailShells = { accent: string; shells: { plain: Shell; ack: Shell } };

export const readSnapshot = (value: unknown): EmailDesignSnapshot | null => {
  const parsed = emailDesignSnapshotSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};

export async function buildShells(snapshot: EmailDesignSnapshot): Promise<EmailShells> {
  const { design, signature } = snapshot;
  const [plain, ack] = await Promise.all([
    renderShell({ design, signature, ack: false }),
    renderShell({ design, signature, ack: true }),
  ]);
  return { accent: design.colors.accent, shells: { plain, ack } };
}

/** The message as the largest email it can become (with the confirmation button), so one check covers every recipient. */
export async function assertEmailFits(
  snapshot: EmailDesignSnapshot,
  email: { subject: string; text: string },
): Promise<void> {
  const rendered = await renderEmail({
    design: snapshot.design,
    signature: snapshot.signature,
    subject: email.subject,
    bodyText: email.text,
    orgName: 'Your organisation',
    ack: true,
  });
  if (rendered.bytes > MAX_BYTES) throw new RecipientError(TOO_LARGE_MESSAGE);
}
