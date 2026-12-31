import type { AnnouncementAck } from '../lib/api';

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** "Ada", "Ada and Ben", "Ada, Ben and 3 others": the names shown, then how many more confirmed. */
export function confirmedByText(names: string[], total: number): string {
  const more = Math.max(total - names.length, 0);
  if (more > 0) return `${names.join(', ')} and ${more} ${more === 1 ? 'other' : 'others'}`;
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Who has confirmed an announcement and who has not. Shown only when partners were asked to confirm. */
export default function ConfirmationsList({ acks }: { acks: AnnouncementAck[] }) {
  if (acks.length === 0) return null;
  const asked = acks.filter((a) => a.status !== 'opted_out');
  const confirmed = acks.filter((a) => a.status === 'acknowledged').length;
  const partners = (n: number) => `${n} partner${n === 1 ? '' : 's'}`;
  const heading =
    asked.length > 0 && confirmed === asked.length
      ? `All ${asked.length} ${asked.length === 1 ? 'partner has' : 'partners have'} confirmed`
      : `${confirmed} of ${partners(asked.length)} have confirmed`;
  return (
    <section style={{ marginBottom: 32 }}>
      <h2
        style={{
          fontSize: 13,
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          color: 'var(--color-text-secondary)',
          marginBottom: 4,
        }}
      >
        Confirmations
      </h2>
      <p style={{ fontSize: 14, color: 'var(--color-text)', margin: '0 0 12px' }}>{heading}</p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
        {acks.map((a) => (
          <li
            key={a.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              padding: '10px 16px',
              borderRadius: 10,
              background: 'var(--surface)',
              border: '1px solid var(--surface-border)',
              fontSize: 13,
            }}
          >
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
              <span style={{ fontWeight: 500, color: 'var(--color-text)' }}>{a.partnerName}</span>
              {a.confirmedBy && a.confirmedBy.length > 0 && (
                <span style={{ display: 'block', color: 'var(--color-text-secondary)', marginTop: 2 }}>
                  Confirmed by{' '}
                  {confirmedByText(
                    a.confirmedBy.map((p) => p.name),
                    a.confirmedCount ?? a.confirmedBy.length,
                  )}
                </span>
              )}
            </span>
            {a.status === 'acknowledged' ? (
              <span style={{ color: 'var(--color-success)' }}>
                ✓ Confirmed{a.acknowledgedAt ? ` ${when(a.acknowledgedAt)}` : ''}
              </span>
            ) : (
              <span style={{ color: 'var(--color-text-secondary)' }}>
                {a.status === 'opted_out' ? 'Opted out' : 'Waiting for confirmation'}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
