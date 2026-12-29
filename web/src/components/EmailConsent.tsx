'use client';

export const EMAIL_CONSENT_TEXT = 'The people on this list expect to hear from my organisation by email.';

/** The box a person ticks before adding email contacts: it is who vouches that the recipients expect the mail. */
export function EmailConsent({ checked, onChange }: { checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <label
      style={{
        display: 'flex',
        gap: 8,
        alignItems: 'flex-start',
        marginTop: 14,
        fontSize: 13,
        color: 'var(--color-text)',
        cursor: 'pointer',
      }}
    >
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ marginTop: 2 }} />
      <span>
        {EMAIL_CONSENT_TEXT}
        <span style={{ display: 'block', fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 2 }}>
          We keep your name and the time with each address. Sending to people who did not ask for it gets email blocked.
        </span>
      </span>
    </label>
  );
}
