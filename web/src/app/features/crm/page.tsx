import Link from 'next/link';
import { PublicPage } from '../../../components/PublicLayout';

const INK = '#0F0E0C';
const SUB = '#6B6560';
const BORDER = '#E0DDD7';
const ACCENT = '#C84000';
const ACCENT_L = '#FEF0E7';
const INTER = "'Inter', system-ui, sans-serif";
const DISPLAY_FONT = 'var(--font-sora), system-ui, sans-serif';

const caps = [
  {
    icon: '🔄',
    title: 'Two-way CRM sync',
    desc: 'Partners in HubSpot, Salesforce, Pipedrive, or Attio appear automatically in ChannelOps. When partner details change in the CRM, ChannelOps stays current — no exports, no imports.',
  },
  {
    icon: '🎯',
    title: 'Target by CRM segment',
    desc: 'Send announcements to everyone in a HubSpot list, a Salesforce account, or an Attio collection. Your CRM segmentation drives your messaging without rebuilding contact lists.',
  },
  {
    icon: '📋',
    title: 'Delivery data back to CRM',
    desc: 'Confirmation status, last contacted, and channel preference flow back into your CRM as contact properties. Your sales team sees the partner comms picture without leaving their tool.',
  },
];

const steps = [
  {
    n: 1,
    title: 'Connect your CRM',
    desc: 'OAuth into HubSpot, Salesforce, Pipedrive, Attio, Notion, or Airtable from Settings → CRM. No API keys to copy — just authorize.',
  },
  {
    n: 2,
    title: 'Choose your sync scope',
    desc: 'Pick which companies, lists, or collections sync as partners. Set how often ChannelOps refreshes from the CRM.',
  },
  {
    n: 3,
    title: 'Send to CRM segments directly',
    desc: 'When drafting an announcement, select a CRM segment as the target audience. ChannelOps resolves their channels and delivers. Results flow back.',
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

const crms = [
  { name: 'HubSpot', color: '#FF7A59' },
  { name: 'Salesforce', color: '#00A1E0' },
  { name: 'Pipedrive', color: '#00C851' },
  { name: 'Attio', color: '#6366F1' },
  { name: 'Notion', color: '#000000' },
  { name: 'Airtable', color: '#18BFFF' },
];

export default function CrmPage() {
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
            CRM Sync
          </div>
          <h1
            style={{
              fontFamily: DISPLAY_FONT,
              fontSize: 'clamp(32px,5vw,52px)',
              fontWeight: 700,
              color: INK,
              lineHeight: 1.1,
              margin: '0 0 20px',
              letterSpacing: '-0.02em',
            }}
          >
            Your CRM contacts.
            <br />
            Reached on their channels.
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
            Sync partners from HubSpot, Salesforce, Pipedrive, Attio, Notion, or Airtable. Target CRM segments directly.
            Delivery results flow back — so your CRM stays current without manual updates.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link
              href="/sign-up"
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
              Get started free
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
              See pricing
            </Link>
          </div>
        </section>

        {/* CRM logos */}
        <section style={{ maxWidth: 640, margin: '0 auto', padding: '0 24px 64px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            {crms.map((c) => (
              <div
                key={c.name}
                style={{
                  background: '#fff',
                  border: `1px solid ${BORDER}`,
                  borderRadius: 8,
                  padding: '10px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: c.color }} />
                <span style={{ fontFamily: INTER, fontSize: 13, fontWeight: 500, color: INK }}>{c.name}</span>
              </div>
            ))}
          </div>
          <p style={{ fontFamily: INTER, fontSize: 12, color: SUB, textAlign: 'center', marginTop: 12 }}>
            All 6 CRM integrations are included for every customer
          </p>
        </section>

        {/* Capabilities */}
        <section style={{ maxWidth: 960, margin: '0 auto', padding: '0 24px 80px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 16 }}>
            {caps.map((c) => (
              <CapCard key={c.title} {...c} />
            ))}
          </div>
        </section>

        {/* How it works */}
        <section style={{ maxWidth: 720, margin: '0 auto', padding: '0 24px 80px' }}>
          <h2
            style={{
              fontFamily: DISPLAY_FONT,
              fontSize: 28,
              fontWeight: 700,
              color: INK,
              textAlign: 'center',
              margin: '0 0 40px',
            }}
          >
            How it works
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
            {steps.map((s, i) => (
              <div
                key={s.n}
                style={{ display: 'flex', gap: 20, paddingBottom: i < steps.length - 1 ? 32 : 0, position: 'relative' }}
              >
                {i < steps.length - 1 && (
                  <div style={{ position: 'absolute', left: 16, top: 36, bottom: 0, width: 2, background: BORDER }} />
                )}
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    background: ACCENT_L,
                    border: `2px solid ${ACCENT}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    zIndex: 1,
                  }}
                >
                  <span style={{ fontFamily: INTER, fontSize: 13, fontWeight: 700, color: ACCENT }}>{s.n}</span>
                </div>
                <div style={{ paddingTop: 5 }}>
                  <p style={{ fontFamily: INTER, fontSize: 15, fontWeight: 600, color: INK, margin: '0 0 6px' }}>
                    {s.title}
                  </p>
                  <p style={{ fontFamily: INTER, fontSize: 13.5, color: SUB, lineHeight: 1.6, margin: 0 }}>{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section style={{ background: INK, padding: '60px 24px', textAlign: 'center' }}>
          <h2 style={{ fontFamily: DISPLAY_FONT, fontSize: 28, fontWeight: 700, color: '#fff', margin: '0 0 12px' }}>
            Your CRM already has the contacts. Now reach them.
          </h2>
          <p
            style={{
              fontFamily: INTER,
              fontSize: 15,
              color: 'rgba(255,255,255,0.65)',
              margin: '0 0 28px',
              maxWidth: 460,
              marginLeft: 'auto',
              marginRight: 'auto',
            }}
          >
            Connect HubSpot, Salesforce, or any supported CRM in under 2 minutes.
          </p>
          <Link
            href="/sign-up"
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
            Connect your CRM free
          </Link>
        </section>
      </main>
    </PublicPage>
  );
}
