'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PublicPage } from '../../components/PublicLayout';
import { creditLabel, money, type PublicPricing } from '../../lib/billing-format';

/* ─── Tokens ─────────────────────────────────────────────────────────────── */
const INK = '#0F0E0C';
const INK_MED = '#3D3B38';
const SUB = '#6B6560';
const DIS = '#A09A93';
const BORDER = '#E0DDD7';
const SURF = '#FFFFFF';
const SURF2 = '#F0EEE9';
const ACCENT = '#C84000';
const WARNING = '#B45309';
const INTER = "'Inter', system-ui, sans-serif";
const FRAUNCES = "'Fraunces', Georgia, serif";

/* ─── PRD §14.1 pricing data ────────────────────────────────────────────── */

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';
const CREDIT_ORDER = ['email', 'sms', 'whatsapp', 'line', 'viber', 'ai'];

const FAQS = [
  {
    q: 'What do I pay for?',
    a: 'You pay for seats. A seat is a person who can sign in. Channels, Spaces and platforms are not limited, and every feature is included.',
  },
  {
    q: 'What are credits?',
    a: 'Some messages cost us money to send, such as texts and WhatsApp messages. Each seat comes with credits every month for these. If a person runs out, they can ask an admin for more, and you can buy more any time.',
  },
  {
    q: 'What happens when I add or remove a seat?',
    a: 'A seat added part-way through a period is charged for the days left. A seat you remove stays until the end of the period you paid for, and the next period is charged for one seat fewer.',
  },
  {
    q: 'How does annual billing work?',
    a: 'You pay once for the year and get a discount compared with paying monthly.',
  },
  {
    q: 'Can I cancel?',
    a: 'Yes, at any time from the billing page. You keep what you paid for until the end of the period.',
  },
];

function usePricing(): PublicPricing | null | 'failed' {
  const [pricing, setPricing] = useState<PublicPricing | null | 'failed'>(null);
  useEffect(() => {
    fetch(`${BASE}/api/pricing`)
      .then((r) => (r.ok ? (r.json() as Promise<PublicPricing>) : Promise.reject(new Error('failed'))))
      .then(setPricing)
      .catch(() => setPricing('failed'));
  }, []);
  return pricing;
}

function SeatCard({ pricing, annual }: { pricing: PublicPricing; annual: boolean }) {
  const priced = pricing.seatPriceCents > 0;
  const perMonth = annual ? Math.round(pricing.annualCents / 12) : pricing.monthlyCents;
  return (
    <div
      style={{ background: INK, color: SURF, borderRadius: 12, padding: '32px 36px', maxWidth: 440, margin: '0 auto' }}
    >
      <p style={{ fontFamily: INTER, fontSize: 13, color: DIS, margin: '0 0 8px' }}>Per person who can sign in</p>
      {priced ? (
        <p style={{ fontFamily: FRAUNCES, fontSize: 52, fontWeight: 700, margin: '0 0 4px', letterSpacing: '-0.02em' }}>
          {money(perMonth)}
          <span style={{ fontFamily: INTER, fontSize: 16, fontWeight: 400, color: DIS }}> / month</span>
        </p>
      ) : (
        <p style={{ fontFamily: FRAUNCES, fontSize: 32, fontWeight: 700, margin: '0 0 4px' }}>Price coming soon</p>
      )}
      {priced && annual && (
        <p style={{ fontFamily: INTER, fontSize: 13, color: DIS, margin: '0 0 16px' }}>
          {money(pricing.annualCents)} per seat, billed once a year
        </p>
      )}
      <ul style={{ fontFamily: INTER, fontSize: 14, lineHeight: 1.9, margin: '16px 0 24px', paddingLeft: 18 }}>
        <li>Every feature and every platform</li>
        <li>No limit on channels, Spaces or partners</li>
        <li>Credits for every seat, each month</li>
      </ul>
      <Link
        href="/sign-up"
        style={{
          display: 'block',
          textAlign: 'center',
          background: ACCENT,
          color: SURF,
          fontFamily: INTER,
          fontWeight: 600,
          padding: '12px 0',
          borderRadius: 8,
          textDecoration: 'none',
        }}
      >
        Start free
      </Link>
    </div>
  );
}

function Allowances({ pricing }: { pricing: PublicPricing }) {
  const rows = CREDIT_ORDER.filter((t) => (pricing.allowances[t] ?? 0) > 0);
  if (rows.length === 0) return null;
  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '48px 24px 0' }}>
      <h2 style={{ fontFamily: FRAUNCES, fontSize: 28, color: INK, margin: '0 0 8px' }}>Credits for every seat</h2>
      <p style={{ fontFamily: INTER, fontSize: 14, color: SUB, margin: '0 0 16px' }}>
        Each seat gets these every month. They do not carry over.
      </p>
      {rows.map((type) => (
        <div
          key={type}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '10px 0',
            borderBottom: `1px solid ${BORDER}`,
            fontFamily: INTER,
            fontSize: 15,
            color: INK_MED,
          }}
        >
          <span>{creditLabel(type)}</span>
          <strong>{(pricing.allowances[type] ?? 0).toLocaleString()}</strong>
        </div>
      ))}
    </div>
  );
}

function Packs({ pricing }: { pricing: PublicPricing }) {
  if (pricing.packs.length === 0) return null;
  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '48px 24px 0' }}>
      <h2 style={{ fontFamily: FRAUNCES, fontSize: 28, color: INK, margin: '0 0 8px' }}>Need more?</h2>
      <p style={{ fontFamily: INTER, fontSize: 14, color: SUB, margin: '0 0 16px' }}>
        Buy extra credits any time. They are kept until they are used.
      </p>
      {pricing.packs.map((pack) => (
        <div
          key={pack.id}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            padding: '10px 0',
            borderBottom: `1px solid ${BORDER}`,
            fontFamily: INTER,
            fontSize: 15,
            color: INK_MED,
          }}
        >
          <span>
            {pack.credits.toLocaleString()} {creditLabel(pack.creditType).toLowerCase()}
          </span>
          <strong>{money(pack.priceCents)}</strong>
        </div>
      ))}
    </div>
  );
}

export default function PricingPage() {
  const [annual, setAnnual] = useState(true);
  const [faqOpen, setFaqOpen] = useState<number | null>(null);
  const pricing = usePricing();

  return (
    <PublicPage>
      <div
        style={{
          borderBottom: `1px solid ${BORDER}`,
          padding: '64px 40px 40px',
          background: SURF,
          textAlign: 'center',
        }}
      >
        <h1
          style={{
            fontFamily: FRAUNCES,
            fontSize: 'clamp(32px, 5vw, 52px)',
            color: INK,
            margin: '0 0 16px',
            lineHeight: 1.1,
          }}
        >
          Pay for people, not for channels
        </h1>
        <p style={{ fontFamily: INTER, fontSize: 16, color: SUB, margin: '0 0 28px', lineHeight: 1.65 }}>
          One price per seat. Every feature, every platform, no limits on channels.
        </p>
        <div
          style={{
            display: 'inline-flex',
            gap: 8,
            background: SURF2,
            border: `1px solid ${BORDER}`,
            borderRadius: 99,
            padding: 5,
          }}
        >
          {[false, true].map((isAnnual) => (
            <button
              key={String(isAnnual)}
              onClick={() => setAnnual(isAnnual)}
              style={{
                fontFamily: INTER,
                fontSize: 13,
                fontWeight: 600,
                padding: '6px 18px',
                borderRadius: 99,
                border: 'none',
                background: annual === isAnnual ? SURF : 'transparent',
                color: annual === isAnnual ? INK : SUB,
                cursor: 'pointer',
              }}
            >
              {isAnnual ? 'Yearly' : 'Monthly'}
            </button>
          ))}
        </div>
      </div>

      <div style={{ background: SURF2, padding: '48px 24px' }}>
        {pricing === null && <p style={{ textAlign: 'center', fontFamily: INTER, color: SUB }}>Loading prices…</p>}
        {pricing === 'failed' && (
          <p style={{ textAlign: 'center', fontFamily: INTER, color: WARNING }}>
            Prices could not be loaded. Please try again in a moment.
          </p>
        )}
        {pricing && pricing !== 'failed' && <SeatCard pricing={pricing} annual={annual} />}
      </div>

      {pricing && pricing !== 'failed' && (
        <>
          <Allowances pricing={pricing} />
          <Packs pricing={pricing} />
        </>
      )}

      <div style={{ maxWidth: 640, margin: '0 auto', padding: '48px 24px 0' }}>
        <h2 style={{ fontFamily: FRAUNCES, fontSize: 28, color: INK, margin: '0 0 8px' }}>Larger teams</h2>
        <p style={{ fontFamily: INTER, fontSize: 14, color: SUB, lineHeight: 1.65, margin: '0 0 12px' }}>
          Single sign-on, automatic user setup, your own domain and a service agreement are available for larger teams.{' '}
          <a href="mailto:hello@channelops.io" style={{ color: ACCENT }}>
            Talk to us
          </a>
          .
        </p>
      </div>

      <div style={{ maxWidth: 640, margin: '0 auto', padding: '48px 24px 80px' }}>
        <h2 style={{ fontFamily: FRAUNCES, fontSize: 28, color: INK, margin: '0 0 16px' }}>Questions</h2>
        {FAQS.map((faq, i) => (
          <div key={faq.q} style={{ borderBottom: `1px solid ${BORDER}` }}>
            <button
              onClick={() => setFaqOpen(faqOpen === i ? null : i)}
              style={{
                width: '100%',
                textAlign: 'left',
                background: 'none',
                border: 'none',
                padding: '16px 0',
                fontFamily: INTER,
                fontSize: 15,
                fontWeight: 600,
                color: INK,
                cursor: 'pointer',
              }}
            >
              {faq.q}
            </button>
            {faqOpen === i && (
              <p style={{ fontFamily: INTER, fontSize: 14, color: SUB, lineHeight: 1.65, margin: '0 0 16px' }}>
                {faq.a}
              </p>
            )}
          </div>
        ))}
      </div>
    </PublicPage>
  );
}
