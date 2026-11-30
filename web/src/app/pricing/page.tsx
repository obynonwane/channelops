'use client';

import { useState } from 'react';
import Link from 'next/link';
import { PublicPage } from '../../components/PublicLayout';

/* ─── Tokens ─────────────────────────────────────────────────────────────── */
const INK = '#0F0E0C';
const INK_MED = '#3D3B38';
const SUB = '#6B6560';
const DIS = '#A09A93';
const BORDER = '#E0DDD7';
const SURF = '#FFFFFF';
const SURF2 = '#F0EEE9';
const ACCENT = '#C84000';
const ACCENT_L = '#FEF0E7';
const SUCCESS = '#15803D';
const SUCCESS_L = '#DCFCE7';
const WARNING = '#B45309';
const WARNING_L = '#FEF3C7';
const INTER = "'Inter', system-ui, sans-serif";
const FRAUNCES = "'Fraunces', Georgia, serif";

/* ─── PRD §14.1 pricing data ────────────────────────────────────────────── */
const PLANS = [
  {
    name: 'Starter',
    // PRD public card: "Up to 10 partners, 3 team members"
    partnerLabel: 'Up to 10 partners',
    partnerSub: '3 team members · 1 workspace',
    channelNote: '20 platform connections (e.g. 10 partners × Slack + Telegram)',
    monthly: 99,
    annualPerMonth: 82, // $990/yr ÷ 12
    annualTotal: 990,
    channels: 20,
    partners: '~10',
    seats: 3,
    spaces: 1,
    broadcasts: 100,
    ai: '10,000',
    highlight: false,
    cta: 'Start free trial',
    features: [
      '100 announcements / month',
      'All 12 platforms included',
      'AI formatting for every platform',
      'Confirmation tracking',
      '1 automation rule',
      '90-day delivery history',
      'Email support',
    ],
    notIncluded: ['Approval workflow', 'SSO / SAML', 'White-label'],
  },
  {
    name: 'Pro',
    partnerLabel: 'Up to 20 partners',
    partnerSub: '8 team members · 2 workspaces',
    channelNote: '40 platform connections (e.g. 20 partners × Slack + Telegram)',
    monthly: 169,
    annualPerMonth: 141, // $1,690/yr ÷ 12
    annualTotal: 1690,
    channels: 40,
    partners: '~20',
    seats: 8,
    spaces: 2,
    broadcasts: 250,
    ai: '30,000',
    highlight: true,
    cta: 'Start free trial',
    features: [
      '250 announcements / month',
      'All 12 platforms included',
      'AI formatting for every platform',
      'Approval workflow',
      'Confirmation tracking & follow-ups',
      'Reminder scheduling',
      '3 automation rules',
      'Delivery analytics',
      'Priority email support',
    ],
    notIncluded: ['SSO / SAML', 'White-label', 'CRM sync'],
  },
  {
    name: 'Growth',
    partnerLabel: 'Up to 30 partners',
    partnerSub: '20 team members · 5 workspaces',
    channelNote: '75 platform connections (e.g. 25 partners × 3 platforms)',
    monthly: 299,
    annualPerMonth: 249, // $2,990/yr ÷ 12
    annualTotal: 2990,
    channels: 75,
    partners: '~25–30',
    seats: 20,
    spaces: 5,
    broadcasts: 500,
    ai: '75,000',
    highlight: false,
    cta: 'Start free trial',
    features: [
      '500 announcements / month',
      'All 12 platforms included',
      'White-label subdomain',
      'Custom email domain',
      'CRM sync (HubSpot, Salesforce)',
      'Scheduled reporting',
      'Unlimited automation rules',
      'Dedicated onboarding',
    ],
    notIncluded: ['SSO / SAML', 'SCIM provisioning'],
  },
  {
    name: 'Scale',
    partnerLabel: 'Up to 100 partners',
    partnerSub: '60 team members · 15 workspaces',
    channelNote: '250 platform connections (e.g. 50 partners × 5 platforms)',
    monthly: 799,
    annualPerMonth: 666, // $7,990/yr ÷ 12
    annualTotal: 7990,
    channels: 250,
    partners: '~50–100',
    seats: 60,
    spaces: 15,
    broadcasts: 2000,
    ai: '300,000',
    highlight: false,
    cta: 'Start free trial',
    features: [
      '2,000 announcements / month',
      'All 12 platforms included',
      'SSO / SAML (Okta, Azure AD, Google)',
      'SCIM provisioning',
      'MFA enforcement',
      'Data residency selection',
      'Audit logs',
      'Agent automation triggers',
      'Branded Reach Add-on eligible',
      'Dedicated success manager',
    ],
    notIncluded: [],
  },
];

const ENTERPRISE_FEATURES = [
  'Unlimited channels, partners, seats, and Spaces',
  'Unlimited broadcasts and AI classifications',
  'Custom domain on every platform (fully branded)',
  'Dedicated cloud infrastructure',
  'Negotiated SLA with uptime guarantee',
  'Custom data retention and residency',
  'Security review & pen-test reports',
  'BYOK (bring your own AI key)',
  'Custom onboarding and training',
  '24/7 priority support',
];

/* ─── Full comparison table (PRD §14.1) ─────────────────────────────────── */
const TIERS = ['Starter', 'Pro', 'Growth', 'Scale', 'Enterprise'];
const COMPARE: { label: string; values: (string | boolean)[] }[] = [
  { label: 'Monthly price', values: ['$99', '$169', '$299', '$799', 'Custom'] },
  { label: 'Channels', values: ['20', '40', '75', '250', 'Unlimited'] },
  { label: 'Partners (estimated)', values: ['~10', '~20', '~25–30', '~50–100', 'Unlimited'] },
  { label: 'Team seats', values: ['3', '8', '20', '60', 'Unlimited'] },
  { label: 'Workspaces (Spaces)', values: ['1', '2', '5', '15', 'Unlimited'] },
  { label: 'Broadcasts / month', values: ['100', '250', '500', '2,000', 'Unlimited'] },
  { label: 'AI classifications / month', values: ['10,000', '30,000', '75,000', '300,000', 'Unlimited'] },
  { label: 'All 11 platforms', values: [true, true, true, true, true] },
  { label: 'Approval workflow', values: [false, true, true, true, true] },
  { label: 'Reminder scheduling', values: [false, true, true, true, true] },
  { label: 'Agent automation rules', values: ['1 rule', '3 rules', 'Unlimited', 'Unlimited', 'Unlimited'] },
  { label: 'White-label subdomain', values: [false, false, true, true, true] },
  { label: 'Custom email domain', values: [false, false, true, true, true] },
  { label: 'CRM sync', values: [false, false, true, true, true] },
  { label: 'SSO / SAML', values: [false, false, false, true, true] },
  { label: 'SCIM provisioning', values: [false, false, false, true, true] },
  { label: 'Audit logs', values: [false, false, false, true, true] },
  { label: 'Custom domain', values: [false, false, false, false, true] },
  { label: 'Dedicated infrastructure', values: [false, false, false, false, true] },
  { label: 'SLA', values: [false, false, false, false, true] },
];

const FAQS = [
  {
    q: 'Is there a free trial?',
    a: 'Yes — every paid plan starts with a 14-day free trial. No payment details required to begin. Your data is retained for 30 days after trial expiry so you can export it before it is deleted.',
  },
  {
    q: 'What is a "broadcast"?',
    a: 'One broadcast = one announcement send event, regardless of how many channels it goes to. Sending one announcement to 50 channels consumes 1 broadcast, not 50. Reminder follow-ups are counted separately (1 per reminder fire event).',
  },
  {
    q: 'What counts as a "channel"?',
    a: 'Each connected Slack workspace, Telegram bot, WhatsApp number, Discord server, Teams team, email address, SMS number, or other integration counts as one channel. You can mix freely across all 11 platforms within your plan limit.',
  },
  {
    q: 'Do all plans include all 11 platforms?',
    a: 'Yes. Every paid plan gives you access to all supported platforms — Slack, Teams, Telegram, WhatsApp, Discord, Google Chat, Email, SMS, Line, Viber, and Mattermost. The channel limit governs how many you can connect, not which ones.',
  },
  {
    q: 'What do my partners see?',
    a: 'On Starter and Pro, messages are sent from shared ChannelOps infrastructure — your partners may see "ChannelOps" or our bot name in some contexts. On Growth you get a custom email domain and display name. Full white-labelling (your own bot accounts, numbers, and brand name everywhere) is available on Scale with the Branded Reach Add-on ($49/mo) or on Enterprise.',
  },
  {
    q: 'How does annual billing work?',
    a: 'Annual plans are billed as a single upfront payment and include 2 months free compared to monthly. You can cancel at any time and receive a pro-rata refund for unused full months.',
  },
  {
    q: 'What happens if I exceed my limits?',
    a: 'You will receive a notification at 80% of any limit. Overages are billed at $0.02 per AI classification unit and $4 per channel above the plan limit. You have 14 days to upgrade before sending is restricted.',
  },
];

/* ─── Components ─────────────────────────────────────────────────────────── */
function Check({ light }: { light?: boolean }) {
  return (
    <svg
      width={15}
      height={15}
      viewBox="0 0 24 24"
      fill="none"
      stroke={light ? '#86EFAC' : SUCCESS}
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}
function Cross() {
  return (
    <svg
      width={13}
      height={13}
      viewBox="0 0 24 24"
      fill="none"
      stroke={DIS}
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

/* ─── Channel estimator ──────────────────────────────────────────────────── */
function ChannelEstimator() {
  const [partners, setPartners] = useState(10);
  const [platforms, setPlatforms] = useState(2);
  const needed = partners * platforms;
  const rec =
    needed <= 20 ? 'Starter' : needed <= 40 ? 'Pro' : needed <= 75 ? 'Growth' : needed <= 250 ? 'Scale' : 'Enterprise';
  const recColor: Record<string, string> = {
    Starter: INK_MED,
    Pro: ACCENT,
    Growth: INK_MED,
    Scale: INK_MED,
    Enterprise: INK_MED,
  };

  return (
    <div
      style={{
        background: SURF,
        border: `1px solid ${BORDER}`,
        borderRadius: 10,
        padding: '24px 28px',
        maxWidth: 560,
        margin: '0 auto',
      }}
    >
      <p
        style={{
          fontFamily: INTER,
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: '0.07em',
          textTransform: 'uppercase',
          color: DIS,
          margin: '0 0 16px',
        }}
      >
        Estimate your channels
      </p>
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 120 }}>
          <label
            style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: SUB, display: 'block', marginBottom: 6 }}
          >
            Partners
          </label>
          <input
            type="number"
            min={1}
            max={500}
            value={partners}
            onChange={(e) => setPartners(Math.max(1, parseInt(e.target.value) || 1))}
            style={{
              width: '100%',
              fontFamily: INTER,
              fontSize: 15,
              fontWeight: 600,
              color: INK,
              border: `1px solid ${BORDER}`,
              borderRadius: 6,
              padding: '8px 12px',
              boxSizing: 'border-box',
              outline: 'none',
            }}
          />
        </div>
        <span style={{ fontFamily: INTER, fontSize: 18, color: DIS, paddingBottom: 10 }}>×</span>
        <div style={{ flex: 1, minWidth: 120 }}>
          <label
            style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: SUB, display: 'block', marginBottom: 6 }}
          >
            Platforms per partner
          </label>
          <input
            type="number"
            min={1}
            max={11}
            value={platforms}
            onChange={(e) => setPlatforms(Math.max(1, Math.min(11, parseInt(e.target.value) || 1)))}
            style={{
              width: '100%',
              fontFamily: INTER,
              fontSize: 15,
              fontWeight: 600,
              color: INK,
              border: `1px solid ${BORDER}`,
              borderRadius: 6,
              padding: '8px 12px',
              boxSizing: 'border-box',
              outline: 'none',
            }}
          />
        </div>
        <span style={{ fontFamily: INTER, fontSize: 18, color: DIS, paddingBottom: 10 }}>=</span>
        <div style={{ flex: 1, minWidth: 120 }}>
          <p style={{ fontFamily: INTER, fontSize: 12, fontWeight: 600, color: SUB, margin: '0 0 6px' }}>
            Channels needed
          </p>
          <p style={{ fontFamily: FRAUNCES, fontSize: 28, fontWeight: 700, color: INK, margin: 0, lineHeight: 1 }}>
            {needed}
          </p>
        </div>
      </div>
      <div
        style={{
          marginTop: 16,
          padding: '12px 16px',
          background: SURF2,
          borderRadius: 7,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span style={{ fontFamily: INTER, fontSize: 13, color: INK_MED }}>Recommended plan:</span>
        <span style={{ fontFamily: INTER, fontSize: 14, fontWeight: 700, color: recColor[rec] }}>
          {rec}{' '}
          {rec !== 'Enterprise' &&
            `— up to ${needed <= 20 ? 10 : needed <= 40 ? 20 : needed <= 75 ? 30 : 100} partners`}
        </span>
      </div>
    </div>
  );
}

/* ─── Page ───────────────────────────────────────────────────────────────── */
export default function PricingPage() {
  const [annual, setAnnual] = useState(true);
  const [faqOpen, setFaqOpen] = useState<number | null>(null);

  return (
    <PublicPage>
      {/* ── Hero ── */}
      <div
        style={{
          borderBottom: `1px solid ${BORDER}`,
          padding: '64px 40px 52px',
          background: SURF,
          textAlign: 'center',
        }}
      >
        <p
          style={{
            fontFamily: INTER,
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: ACCENT,
            marginBottom: 12,
          }}
        >
          Pricing
        </p>
        <h1
          style={{
            fontFamily: FRAUNCES,
            fontSize: 'clamp(32px, 5vw, 52px)',
            fontWeight: 700,
            letterSpacing: '-0.028em',
            color: INK,
            margin: '0 0 16px',
            lineHeight: 1.1,
          }}
        >
          Simple, transparent pricing
        </h1>
        <p style={{ fontFamily: INTER, fontSize: 16, color: SUB, margin: '0 0 10px', lineHeight: 1.65 }}>
          Start free. No payment details required. All 11 platforms included at every tier.
        </p>
        <p style={{ fontFamily: INTER, fontSize: 13, color: DIS, margin: '0 0 36px' }}>
          14-day free trial — no credit card needed.
        </p>

        {/* Billing toggle */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            background: SURF2,
            border: `1px solid ${BORDER}`,
            borderRadius: 99,
            padding: '5px 6px',
          }}
        >
          <button
            onClick={() => setAnnual(false)}
            style={{
              fontFamily: INTER,
              fontSize: 13,
              fontWeight: 600,
              padding: '6px 18px',
              borderRadius: 99,
              border: 'none',
              background: !annual ? SURF : 'transparent',
              color: !annual ? INK : SUB,
              cursor: 'pointer',
              boxShadow: !annual ? '0 1px 4px rgba(15,14,12,0.10)' : 'none',
              transition: 'all 150ms',
            }}
          >
            Monthly
          </button>
          <button
            onClick={() => setAnnual(true)}
            style={{
              fontFamily: INTER,
              fontSize: 13,
              fontWeight: 600,
              padding: '6px 18px',
              borderRadius: 99,
              border: 'none',
              background: annual ? SURF : 'transparent',
              color: annual ? INK : SUB,
              cursor: 'pointer',
              boxShadow: annual ? '0 1px 4px rgba(15,14,12,0.10)' : 'none',
              transition: 'all 150ms',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            Annual
            <span
              style={{
                fontFamily: INTER,
                fontSize: 10,
                fontWeight: 700,
                background: SUCCESS_L,
                color: SUCCESS,
                padding: '2px 7px',
                borderRadius: 99,
              }}
            >
              2 months free
            </span>
          </button>
        </div>
      </div>

      {/* ── Plan cards ── */}
      <div style={{ background: SURF2, padding: '52px 40px' }}>
        <div
          style={{ maxWidth: 1200, margin: '0 auto', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}
        >
          {PLANS.map((plan) => (
            <div
              key={plan.name}
              style={{
                background: plan.highlight ? INK : SURF,
                border: plan.highlight ? `2px solid ${INK}` : `1px solid ${BORDER}`,
                borderRadius: 12,
                padding: '28px 22px',
                display: 'flex',
                flexDirection: 'column',
                position: 'relative',
              }}
            >
              {plan.highlight && (
                <div
                  style={{
                    position: 'absolute',
                    top: -12,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    background: ACCENT,
                    color: '#fff',
                    fontFamily: INTER,
                    fontSize: 10,
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    padding: '4px 12px',
                    borderRadius: 99,
                    whiteSpace: 'nowrap',
                  }}
                >
                  Most popular
                </div>
              )}

              <p
                style={{
                  fontFamily: INTER,
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  color: plan.highlight ? 'rgba(245,241,235,0.45)' : DIS,
                  margin: '0 0 5px',
                }}
              >
                {plan.name}
              </p>
              <p
                style={{
                  fontFamily: INTER,
                  fontSize: 12.5,
                  color: plan.highlight ? 'rgba(245,241,235,0.55)' : SUB,
                  margin: '0 0 18px',
                  lineHeight: 1.5,
                }}
              >
                {plan.partnerLabel.replace('Up to ', 'For teams with up to ').replace('partners', 'partners.')}
              </p>

              {/* Price */}
              <div style={{ margin: '0 0 6px' }}>
                <span
                  style={{
                    fontFamily: FRAUNCES,
                    fontSize: 38,
                    fontWeight: 700,
                    color: plan.highlight ? '#F5F1EB' : INK,
                    letterSpacing: '-0.03em',
                  }}
                >
                  ${annual ? plan.annualPerMonth : plan.monthly}
                </span>
                <span
                  style={{
                    fontFamily: INTER,
                    fontSize: 12,
                    color: plan.highlight ? 'rgba(245,241,235,0.4)' : DIS,
                    marginLeft: 4,
                  }}
                >
                  / mo
                </span>
              </div>
              {annual && (
                <p
                  style={{
                    fontFamily: INTER,
                    fontSize: 11,
                    color: plan.highlight ? 'rgba(245,241,235,0.4)' : DIS,
                    margin: '0 0 16px',
                  }}
                >
                  Billed ${plan.annualTotal.toLocaleString()}/year
                </p>
              )}
              {!annual && <div style={{ margin: '0 0 16px' }} />}

              {/* Partner count — the headline limit customers care about */}
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 7,
                  marginBottom: 6,
                  background: plan.highlight ? 'rgba(255,255,255,0.07)' : SURF2,
                }}
              >
                <p
                  style={{
                    fontFamily: FRAUNCES,
                    fontSize: 17,
                    fontWeight: 700,
                    color: plan.highlight ? '#F5F1EB' : INK,
                    margin: '0 0 2px',
                    letterSpacing: '-0.01em',
                  }}
                >
                  {plan.partnerLabel}
                </p>
                <p
                  style={{
                    fontFamily: INTER,
                    fontSize: 11.5,
                    color: plan.highlight ? 'rgba(245,241,235,0.5)' : SUB,
                    margin: 0,
                  }}
                >
                  {plan.partnerSub}
                </p>
              </div>

              {/* Channel count explained in plain language */}
              <p
                style={{
                  fontFamily: INTER,
                  fontSize: 11,
                  color: plan.highlight ? 'rgba(245,241,235,0.38)' : DIS,
                  margin: '0 0 14px',
                  lineHeight: 1.5,
                  paddingLeft: 2,
                }}
              >
                {plan.channelNote}
              </p>

              <Link
                href="/sign-up"
                style={{
                  display: 'block',
                  textAlign: 'center',
                  padding: '10px',
                  background: plan.highlight ? ACCENT : INK,
                  color: '#fff',
                  borderRadius: 6,
                  fontFamily: INTER,
                  fontSize: 13,
                  fontWeight: 600,
                  textDecoration: 'none',
                  marginBottom: 20,
                }}
              >
                {plan.cta}
              </Link>

              <div
                style={{
                  height: 1,
                  background: plan.highlight ? 'rgba(255,255,255,0.09)' : BORDER,
                  margin: '0 0 16px',
                }}
              />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 9, flex: 1 }}>
                {plan.features.map((f) => (
                  <div key={f} style={{ display: 'flex', alignItems: 'flex-start', gap: 7 }}>
                    <span style={{ marginTop: 1, flexShrink: 0 }}>
                      <Check light={plan.highlight} />
                    </span>
                    <span
                      style={{
                        fontFamily: INTER,
                        fontSize: 12,
                        color: plan.highlight ? 'rgba(245,241,235,0.72)' : INK_MED,
                        lineHeight: 1.45,
                      }}
                    >
                      {f}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Enterprise card */}
        <div style={{ maxWidth: 1200, margin: '16px auto 0' }}>
          <div
            style={{
              background: SURF,
              border: `1px solid ${BORDER}`,
              borderRadius: 12,
              padding: '28px 36px',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 24,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                <p
                  style={{
                    fontFamily: INTER,
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    color: DIS,
                    margin: 0,
                  }}
                >
                  Enterprise
                </p>
                <span
                  style={{
                    fontFamily: INTER,
                    fontSize: 10,
                    fontWeight: 700,
                    background: ACCENT_L,
                    color: ACCENT,
                    padding: '2px 8px',
                    borderRadius: 99,
                  }}
                >
                  Custom pricing
                </span>
              </div>
              <p
                style={{
                  fontFamily: INTER,
                  fontSize: 13,
                  color: SUB,
                  margin: '0 0 16px',
                  lineHeight: 1.5,
                  maxWidth: 540,
                }}
              >
                Custom volume, dedicated infrastructure, fully branded on every platform, and a negotiated SLA.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 24px' }}>
                {ENTERPRISE_FEATURES.map((f) => (
                  <span
                    key={f}
                    style={{
                      fontFamily: INTER,
                      fontSize: 12,
                      color: INK_MED,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <Check /> {f}
                  </span>
                ))}
              </div>
            </div>
            <a
              href="mailto:hello@channelops.io"
              style={{
                display: 'inline-block',
                padding: '12px 28px',
                background: INK,
                color: '#fff',
                borderRadius: 6,
                fontFamily: INTER,
                fontSize: 13,
                fontWeight: 600,
                textDecoration: 'none',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              Talk to sales →
            </a>
          </div>
        </div>

        {/* Overage note */}
        <p
          style={{
            fontFamily: INTER,
            fontSize: 12,
            color: DIS,
            textAlign: 'center',
            margin: '20px auto 0',
            maxWidth: 600,
          }}
        >
          Overages: $0.02 per AI classification unit above limit · $4 per channel above limit. WhatsApp conversations
          included up to plan fair-use cap; $0.20/conversation above cap.
        </p>
      </div>

      {/* ── Channel estimator ── */}
      <div
        style={{
          borderTop: `1px solid ${BORDER}`,
          borderBottom: `1px solid ${BORDER}`,
          padding: '56px 40px',
          background: SURF,
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          <p
            style={{
              fontFamily: INTER,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: ACCENT,
              marginBottom: 10,
            }}
          >
            Not sure which plan?
          </p>
          <h2
            style={{
              fontFamily: FRAUNCES,
              fontSize: 'clamp(22px, 3vw, 32px)',
              fontWeight: 700,
              letterSpacing: '-0.022em',
              color: INK,
              margin: '0 0 8px',
            }}
          >
            Estimate your channel count
          </h2>
          <p style={{ fontFamily: INTER, fontSize: 14, color: SUB, margin: 0 }}>
            One channel = one platform connection per partner. Partners typically use 2–4 platforms.
          </p>
        </div>
        <ChannelEstimator />
      </div>

      {/* ── What partners see disclosure ── */}
      <div style={{ background: WARNING_L, borderBottom: `1px solid ${BORDER}`, padding: '20px 40px' }}>
        <div style={{ maxWidth: 860, margin: '0 auto', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <span style={{ fontSize: 16, flexShrink: 0 }}>ℹ️</span>
          <div>
            <p style={{ fontFamily: INTER, fontSize: 13, fontWeight: 600, color: WARNING, margin: '0 0 4px' }}>
              What do your partners see?
            </p>
            <p style={{ fontFamily: INTER, fontSize: 12.5, color: INK_MED, margin: 0, lineHeight: 1.6 }}>
              On Starter and Pro, messages are delivered via shared ChannelOps infrastructure — partners may see
              "ChannelOps" as the sender in some contexts. <strong>Growth</strong> adds a custom email domain and
              display name. <strong>Scale</strong> is eligible for the Branded Reach Add-on ($49/mo) for a dedicated
              WhatsApp number, SMS number, and custom Telegram bot username. <strong>Enterprise</strong> gets fully
              branded infrastructure on every platform.
            </p>
          </div>
        </div>
      </div>

      {/* ── Comparison table ── */}
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '72px 40px' }}>
        <div style={{ textAlign: 'center', marginBottom: 40 }}>
          <p
            style={{
              fontFamily: INTER,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: ACCENT,
              marginBottom: 10,
            }}
          >
            Compare
          </p>
          <h2
            style={{
              fontFamily: FRAUNCES,
              fontSize: 'clamp(24px, 3.5vw, 36px)',
              fontWeight: 700,
              letterSpacing: '-0.022em',
              color: INK,
              margin: 0,
            }}
          >
            Full feature comparison
          </h2>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: INTER }}>
            <thead>
              <tr>
                <th
                  style={{
                    textAlign: 'left',
                    padding: '12px 16px',
                    fontSize: 11,
                    fontWeight: 700,
                    color: DIS,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    borderBottom: `2px solid ${BORDER}`,
                  }}
                >
                  Feature
                </th>
                {TIERS.map((t, i) => (
                  <th
                    key={t}
                    style={{
                      textAlign: 'center',
                      padding: '12px 16px',
                      fontSize: 13,
                      fontWeight: 700,
                      color: i === 1 ? ACCENT : INK,
                      borderBottom: `2px solid ${i === 1 ? ACCENT : BORDER}`,
                      minWidth: 100,
                    }}
                  >
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((row, ri) => (
                <tr key={row.label} style={{ background: ri % 2 === 0 ? SURF : SURF2 }}>
                  <td
                    style={{ padding: '10px 16px', fontSize: 13, color: INK_MED, borderBottom: `1px solid ${BORDER}` }}
                  >
                    {row.label}
                  </td>
                  {row.values.map((v, ci) => (
                    <td
                      key={ci}
                      style={{ textAlign: 'center', padding: '10px 16px', borderBottom: `1px solid ${BORDER}` }}
                    >
                      {typeof v === 'boolean' ? (
                        v ? (
                          <Check />
                        ) : (
                          <Cross />
                        )
                      ) : (
                        <span style={{ fontSize: 12.5, color: INK_MED, fontWeight: 500 }}>{v}</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Branded Reach Add-on ── */}
      <div style={{ maxWidth: 960, margin: '0 auto', padding: '72px 40px 0' }}>
        <div
          style={{
            background: SURF,
            border: `1px solid ${BORDER}`,
            borderRadius: 14,
            padding: '36px 40px',
            display: 'flex',
            gap: 40,
            flexWrap: 'wrap',
            alignItems: 'flex-start',
          }}
        >
          <div style={{ flex: 1, minWidth: 260 }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                background: ACCENT_L,
                borderRadius: 99,
                padding: '4px 12px',
                marginBottom: 16,
              }}
            >
              <span
                style={{
                  fontFamily: INTER,
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: ACCENT,
                }}
              >
                Add-on
              </span>
            </div>
            <h2
              style={{
                fontFamily: FRAUNCES,
                fontSize: 24,
                fontWeight: 700,
                color: INK,
                margin: '0 0 10px',
                letterSpacing: '-0.02em',
              }}
            >
              Branded Reach
            </h2>
            <p
              style={{
                fontFamily: INTER,
                fontSize: 14,
                color: SUB,
                lineHeight: 1.65,
                margin: '0 0 20px',
                maxWidth: 420,
              }}
            >
              Replace generic sender identities with your own brand on every message. SMS arrives from your name, not a
              phone number. Emails carry your logo and domain.
            </p>
            <Link
              href="/features/branded-reach"
              style={{ fontFamily: INTER, fontSize: 13.5, fontWeight: 600, color: ACCENT, textDecoration: 'none' }}
            >
              Learn more →
            </Link>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: '0 0 auto', minWidth: 220 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
              <span style={{ fontFamily: FRAUNCES, fontSize: 40, fontWeight: 700, color: INK }}>$49</span>
              <span style={{ fontFamily: INTER, fontSize: 14, color: SUB }}>/month</span>
            </div>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {[
                'Alphanumeric SMS sender ID',
                'Custom email logo & domain',
                'RCS rich messaging',
                'Available on Scale & Enterprise',
              ].map((f) => (
                <li
                  key={f}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontFamily: INTER,
                    fontSize: 13,
                    color: INK_MED,
                  }}
                >
                  <span style={{ color: SUCCESS, fontWeight: 700 }}>✓</span> {f}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* ── FAQ ── */}
      <div style={{ background: SURF2, borderTop: `1px solid ${BORDER}`, padding: '72px 40px' }}>
        <div style={{ maxWidth: 720, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: 36 }}>
            <p
              style={{
                fontFamily: INTER,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: ACCENT,
                marginBottom: 10,
              }}
            >
              FAQ
            </p>
            <h2
              style={{
                fontFamily: FRAUNCES,
                fontSize: 'clamp(24px, 3.5vw, 36px)',
                fontWeight: 700,
                letterSpacing: '-0.022em',
                color: INK,
                margin: 0,
              }}
            >
              Common questions
            </h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {FAQS.map((f, i) => (
              <div
                key={i}
                style={{ background: SURF, border: `1px solid ${BORDER}`, borderRadius: 8, overflow: 'hidden' }}
              >
                <button
                  onClick={() => setFaqOpen(faqOpen === i ? null : i)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '16px 20px',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    fontFamily: INTER,
                    textAlign: 'left',
                  }}
                >
                  <span style={{ fontSize: 14, fontWeight: 600, color: INK }}>{f.q}</span>
                  <span
                    style={{
                      fontSize: 18,
                      color: DIS,
                      flexShrink: 0,
                      marginLeft: 16,
                      transform: faqOpen === i ? 'rotate(45deg)' : 'none',
                      transition: 'transform 200ms',
                      display: 'inline-block',
                    }}
                  >
                    +
                  </span>
                </button>
                {faqOpen === i && (
                  <div style={{ padding: '0 20px 16px', fontFamily: INTER, fontSize: 14, color: SUB, lineHeight: 1.7 }}>
                    {f.a}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── CTA ── */}
      <div style={{ background: SURF, borderTop: `1px solid ${BORDER}`, padding: '72px 40px', textAlign: 'center' }}>
        <h2
          style={{
            fontFamily: FRAUNCES,
            fontSize: 'clamp(26px, 4vw, 40px)',
            fontWeight: 700,
            letterSpacing: '-0.022em',
            color: INK,
            margin: '0 0 14px',
            lineHeight: 1.18,
          }}
        >
          Ready to send your first announcement?
        </h2>
        <p style={{ fontFamily: INTER, fontSize: 15, color: SUB, margin: '0 0 28px' }}>
          14-day free trial. No payment details required.
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link
            href="/sign-up"
            style={{
              background: ACCENT,
              color: '#fff',
              borderRadius: 5,
              padding: '12px 28px',
              fontSize: 14,
              fontWeight: 700,
              textDecoration: 'none',
              fontFamily: INTER,
            }}
          >
            Get started free
          </Link>
          <a
            href="mailto:hello@channelops.io"
            style={{
              background: SURF,
              color: INK_MED,
              border: `1px solid ${BORDER}`,
              borderRadius: 5,
              padding: '12px 28px',
              fontSize: 14,
              fontWeight: 500,
              textDecoration: 'none',
              fontFamily: INTER,
            }}
          >
            Talk to sales
          </a>
        </div>
      </div>
    </PublicPage>
  );
}
