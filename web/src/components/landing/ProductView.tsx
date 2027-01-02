import StatusDot, { type StatusKind } from '../StatusDot';

const ROWS: { name: string; kind: StatusKind; label: string }[] = [
  { name: 'WhatsApp · Partners EU', kind: 'read', label: 'Read' },
  { name: 'Telegram · Launch group', kind: 'delivered', label: 'Delivered' },
  { name: 'Email · 42 contacts', kind: 'sent', label: 'Sent' },
  { name: 'Slack · #partners', kind: 'waiting', label: 'Waiting for reply' },
  { name: 'Discord · Community', kind: 'failed', label: 'Failed: the bot was removed from the server' },
];

export default function ProductView() {
  return (
    <section id="product" className="lp-wrap lp-section">
      <h2 className="lp-h2">Know where every message stands</h2>
      <p className="lp-sub" style={{ marginTop: 16 }}>
        Every channel shows one marker and one word. A ring waits, a dot has arrived, a square failed, and it tells you
        why.
      </p>
      <div className="lp-card" style={{ marginTop: 32 }}>
        {ROWS.map((r) => (
          <div key={r.name} className="lp-row">
            <span style={{ fontWeight: 600 }}>{r.name}</span>
            <StatusDot kind={r.kind} label={r.label} />
          </div>
        ))}
      </div>
    </section>
  );
}
