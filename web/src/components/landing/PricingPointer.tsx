import Link from 'next/link';

export default function PricingPointer() {
  return (
    <section id="pricing" className="lp-wrap lp-section">
      <h2 className="lp-h2">One price per seat. Every feature.</h2>
      <p className="lp-sub" style={{ marginTop: 16 }}>
        No limit on channels, Spaces or team members. Start with a 14-day free trial, no card needed.
      </p>
      <p style={{ marginTop: 20 }}>
        <Link href="/pricing" style={{ color: 'var(--color-brand-text)', fontWeight: 600 }}>
          See pricing →
        </Link>
      </p>
    </section>
  );
}
