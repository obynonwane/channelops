import { fillMarkers } from './email-design-markers.js';
import { textToHtml } from '../services/email-layout.js';

type Shell = { html: string; text: string };
export type StoredDesign = { accent: string; shells: { plain: Shell; ack: Shell } };

const isShell = (v: unknown): v is Shell =>
  typeof v === 'object' && v !== null && typeof (v as Shell).html === 'string' && typeof (v as Shell).text === 'string';

/** The layout the api stored with an email Preview, or null for an email with no design (or a stored one we cannot read). */
export function readStoredDesign(payload: unknown): StoredDesign | null {
  const design = (payload as { design?: Partial<StoredDesign> & { shells?: Partial<StoredDesign['shells']> } } | null)
    ?.design;
  if (!design || typeof design.accent !== 'string') return null;
  const { plain, ack } = design.shells ?? {};
  return isShell(plain) && isShell(ack) ? { accent: design.accent, shells: { plain, ack } } : null;
}

type Recipient = {
  subject: string;
  text: string;
  orgName: string;
  unsubscribeUrl: string;
  confirmUrl?: string | undefined;
  extendUrl?: string | undefined;
};

/** One recipient's copy of a designed email: the layout with their message, name and links filled in. */
export function fillDesignedEmail(design: StoredDesign, r: Recipient): Shell {
  const layout = r.confirmUrl ? design.shells.ack : design.shells.plain;
  const values = {
    unsubscribe: r.unsubscribeUrl,
    confirm: r.confirmUrl,
    extend: r.extendUrl,
    subject: r.subject,
    orgName: r.orgName,
  };
  return {
    html: fillMarkers(layout.html, { ...values, body: textToHtml(r.text, design.accent) }, 'html'),
    text: fillMarkers(layout.text, { ...values, body: r.text.trim() }, 'text'),
  };
}
