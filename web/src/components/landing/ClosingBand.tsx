import Link from 'next/link';

export default function ClosingBand() {
  return (
    <section id="closing" className="lp-close">
      <div className="lp-wrap">
        <h2 className="lp-h2">Stop copy-pasting into every app.</h2>
        <p style={{ margin: '16px 0 28px', color: 'var(--color-on-ink-muted)' }}>
          Connect your channels in 3 minutes. 14 days free, no card.
        </p>
        <Link href="/sign-up" className="lp-cta">
          Get started free
        </Link>
      </div>
    </section>
  );
}
