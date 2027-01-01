'use client';

import { useState, type CSSProperties, type ReactNode } from 'react';
import { adminFetch } from '@/lib/admin-fetch';
import { useToast } from '@/components/Toast';
import { Btn, Card, FormField, Note, ReasonField, Select } from '@/components/ui';

export type Settings = {
  billing: {
    seatPriceCents: number;
    annualDiscountMonths: number;
    paymentGraceDays: number;
    paymentRetryDays: number[];
    alertLevels: number[];
    creditsEnforced: boolean;
  };
  creditTypes: { creditType: string; allowancePerSeatMonthly: number }[];
  rates: { creditType: string; country: string; category: string; creditsPerSend: number }[];
  packs: { id: string; creditType: string; name: string; credits: number; priceCents: number; active: boolean }[];
};

export const CREDIT_TYPE_LABELS: Record<string, string> = {
  email: 'Email',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  line: 'Line',
  viber: 'Viber',
  ai: 'AI',
};

export const card: CSSProperties = {
  background: '#fff',
  border: '1px solid #E5E3DF',
  borderRadius: 8,
  padding: '1.25rem',
  marginBottom: '1.5rem',
};
export const input: CSSProperties = {
  padding: '6px 8px',
  border: '1px solid #D1D5DB',
  borderRadius: 6,
  fontSize: 13,
  width: 120,
};
export const button: CSSProperties = {
  padding: '6px 14px',
  border: 'none',
  borderRadius: 6,
  background: '#C84000',
  color: '#fff',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
};

export function errorText(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // not JSON: show the text as it is
  }
  return raw.includes('"success":false') ? 'One of the values is not allowed. Check the numbers and try again.' : raw;
}

export const dollars = (cents: number) => (cents / 100).toFixed(2);

export function Section(p: { title: string; hint?: string; footer?: ReactNode; children: ReactNode }) {
  return (
    <Card {...(p.hint ? { hint: p.hint } : {})} title={p.title} footer={p.footer}>
      <div className="ui-card-pad">{p.children}</div>
    </Card>
  );
}

export const Field = FormField;

/** Sends one staff change and reports the result. Every change needs a reason, which goes to the audit log. */
export function useChange(onDone: () => Promise<void>, onSaved?: () => void) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const send = async (
    method: string,
    path: string,
    body: unknown,
    success = 'Saved. It is in the audit log.',
  ): Promise<boolean> => {
    setBusy(true);
    setMessage(null);
    try {
      await adminFetch<unknown>(path, { method, body: JSON.stringify(body) });
      toast({ ok: true, text: success });
      onSaved?.();
      await onDone().catch(() => toast({ ok: false, text: 'Saved, but the page could not refresh. Reload it.' }));
      return true;
    } catch (e) {
      setMessage({ ok: false, text: errorText(e) });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { send, busy, message };
}

export const Result = Note;

export const NEEDS_REASON = 'Fill in every box, including the reason, to save.';

/** The hover text for a greyed-out Save: the real cause, or nothing when the button is live. */
export function whyOff(opts: { busy?: boolean; allowed?: boolean; ready: boolean }): string | undefined {
  if (opts.busy) return 'Saving…';
  if (opts.allowed === false) return 'Only a super admin can change this.';
  return opts.ready ? undefined : NEEDS_REASON;
}

export function SaveFooter(p: {
  reason: string;
  setReason: (v: string) => void;
  busy: boolean;
  ready?: boolean;
  label?: string;
  onSave: () => void;
}) {
  const ready = !!p.reason.trim() && (p.ready ?? true);
  return (
    <>
      <ReasonField value={p.reason} onChange={p.setReason} width={380} />
      <Btn disabled={p.busy || !ready} title={whyOff({ busy: p.busy, ready })} onClick={p.onSave}>
        {p.label ?? 'Save'}
      </Btn>
    </>
  );
}

export function CreditTypeSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label="Credit type">
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(CREDIT_TYPE_LABELS).map(([type, label]) => (
          <option key={type} value={type}>
            {label}
          </option>
        ))}
      </Select>
    </Field>
  );
}
