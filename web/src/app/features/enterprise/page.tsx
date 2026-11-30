import Link from 'next/link';
import { PublicPage } from '../../../components/PublicLayout';

const INK = '#0F0E0C';
const SUB = '#6B6560';
const BORDER = '#E0DDD7';
const ACCENT = '#C84000';
const ACCENT_L = '#FEF0E7';
const SUCCESS = '#15803D';
const SUCCESS_L = '#DCFCE7';
const INTER = "'Inter', system-ui, sans-serif";
const FRAUNCES = "'Fraunces', Georgia, serif";

const caps = [
  {
    icon: '🔐',
    title: 'SSO & SCIM provisioning',
    desc: 'Integrate with Okta, Azure AD, or any SAML 2.0 identity provider. Auto-provision and deprovision seats via SCIM. Security team keeps full control of access.',
  },
  {
    icon: '🏢',
    title: 'Custom domain & white-label',
    desc: 'Serve ChannelOps from your own subdomain. Partners see your brand, not ours — in the app, in emails, and in partner-facing portals.',
  },
  {
    icon: '📋',
    title: 'Audit log & compliance',
    desc: 'Every send, approval, role change, and configuration update is logged with actor, timestamp, and outcome. Export for SOC 2 reviews, internal audits, or eDiscovery.',
  },
  {
    icon: '🛡️',
    title: 'RBAC & multi-Space isolation',
    desc: 'Unlimited Spaces with granular roles — Owner, Admin, Operator, Drafter, Viewer. Keep divisions or product lines isolated without separate accounts.',
  },
  {
    icon: '⚡',
    title: 'Dedicated infrastructure',
    desc: 'Enterprise customers get a dedicated deployment with isolated compute, database, and queue. No resource contention from other tenants.',
  },
  {
    icon: '🤝',
    title: 'Dedicated support & SLA',
    desc: 'A named CSM, a private Slack channel with the engineering team, and a 99.9% uptime SLA backed by credits. Enterprise-grade support when you need it.',
  },
];

function CapCard({ icon, title, desc }: { icon: string; title: string; desc: string }) {
  return (
    <div
      style={{
        background: '#fff',
        border: `1px solid ${BORDER}`,
        borderRadius: 10,
        padding: '24px 22px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <span style={{ fontSize: 26 }}>{icon}</span>
      <p style={{ fontFamily: INTER, fontSize: 15, fontWeight: 600, color: INK, margin: 0 }}>{title}</p>
      <p style={{ fontFamily: INTER, fontSize: 13.5, color: SUB, lineHeight: 1.6, margin: 0 }}>{desc}</p>
    </div>
  );
}

const included = [
  'Custom channel and seat limits',
  'Custom domain (your-company.channelops.io or CNAME)',
  'SSO via SAML 2.0 or OIDC',
  'SCIM user provisioning',
  'Unlimited Spaces',
  'Dedicated compute & database',
  'Advanced audit log with export',
  'Branded Reach add-on included',
  'Priority API rate limits',
  'Named CSM + private Slack channel',
  '99.9% uptime SLA with credits',
  'Custom MSA / DPA available',
];

export default function EnterprisePage() {
  return (
    <PublicPage>
      <main style={{ background: '#F7F6F3', minHeight: '100vh' }}>
        <section style={{ maxWidth: 720, margin: '0 auto', padding: '80px 24px 56px', textAlign: 'center' }}>
          <p style={{ fontFamily: INTER, fontSize: 13, color: SUB, marginBottom: 16 }}>
            <Link href="/" style={{ color: ACCENT, textDecoration: 'none' }}>
              ChannelOps
            </Link>
            <span style={{ color: BORDER, margin: '0 8px' }}>›</span>
            Features
          </p>
          <div
            style={{
              display: 'inline-block',
              background: ACCENT_L,
              color: ACCENT,
              fontFamily: INTER,
              fontSize: 12,
              fontWeight: 600,
              padding: '4px 12px',
              borderRadius: 99,
              marginBottom: 20,
            }}
          >
            Enterprise
          </div>
          <h1
            style={{
              fontFamily: FRAUNCES,
              fontSize: 'clamp(32px,5vw,52px)',
              fontWeight: 700,
              color: INK,
              lineHeight: 1.1,
              margin: '0 0 20px',
              letterSpacing: '-0.02em',
            }}
          >
            Built for companies that
            <br />
            can&apos;t afford gaps.
          </h1>
          <p
            style={{
              fontFamily: INTER,
              fontSize: 16,
              color: SUB,
              lineHeight: 1.7,
              margin: '0 0 32px',
              maxWidth: 560,
              marginLeft: 'auto',
              marginRight: 'auto',
            }}
          >
            SSO, SCIM, custom domains, dedicated infrastructure, audit logs, and a named support team. Everything large
            partner networks need — deployed under your terms.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link
              href="mailto:enterprise@channelops.io"
              style={{
                background: ACCENT,
                color: '#fff',
                fontFamily: INTER,
                fontSize: 14,
                fontWeight: 600,
                padding: '12px 26px',
                borderRadius: 6,
                textDecoration: 'none',
              }}
            >
              Talk to sales
            </Link>
            <Link
              href="/pricing"
              style={{
                background: '#fff',
                color: INK,
                fontFamily: INTER,
                fontSize: 14,
                fontWeight: 500,
                padding: '12px 26px',
                borderRadius: 6,
                textDecoration: 'none',
                border: `1px solid ${BORDER}`,
              }}
            >
              Compare all plans
            </Link>
          </div>
        </section>

        {/* What's included checklist */}
        <section style={{ maxWidth: 720, margin: '0 auto', padding: '0 24px 64px' }}>
          <div style={{ background: '#fff', border: `1px solid ${BORDER}`, borderRadius: 12, padding: 28 }}>
            <p
              style={{
                fontFamily: INTER,
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: SUB,
                margin: '0 0 16px',
              }}
            >
              Everything in Enterprise
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 10 }}>
              {included.map((item) => (
                <div key={item} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      background: SUCCESS_L,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <svg
                      width={10}
                      height={10}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke={SUCCESS}
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                  <span style={{ fontFamily: INTER, fontSize: 13, color: INK }}>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Capabilities */}
        <section style={{ maxWidth: 960, margin: '0 auto', padding: '0 24px 80px' }}>
          <h2
            style={{
              fontFamily: FRAUNCES,
              fontSize: 28,
              fontWeight: 700,
              color: INK,
              textAlign: 'center',
              margin: '0 0 32px',
            }}
          >
            Built for enterprise scale
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 16 }}>
            {caps.map((c) => (
              <CapCard key={c.title} {...c} />
            ))}
          </div>
        </section>

        {/* CTA */}
        <section style={{ background: INK, padding: '60px 24px', textAlign: 'center' }}>
          <h2 style={{ fontFamily: FRAUNCES, fontSize: 28, fontWeight: 700, color: '#fff', margin: '0 0 12px' }}>
            Ready to talk?
          </h2>
          <p
            style={{
              fontFamily: INTER,
              fontSize: 15,
              color: 'rgba(255,255,255,0.65)',
              margin: '0 0 28px',
              maxWidth: 440,
              marginLeft: 'auto',
              marginRight: 'auto',
            }}
          >
            Custom contracts, pricing, and deployment options available. We typically respond within one business day.
          </p>
          <Link
            href="mailto:enterprise@channelops.io"
            style={{
              background: '#fff',
              color: INK,
              fontFamily: INTER,
              fontSize: 14,
              fontWeight: 600,
              padding: '13px 30px',
              borderRadius: 6,
              textDecoration: 'none',
            }}
          >
            Contact enterprise sales
          </Link>
        </section>
      </main>
    </PublicPage>
  );
}
