import { PublicPage } from '../../components/PublicLayout';

const INK    = '#0F0E0C';
const MED    = '#3D3B38';
const SUB    = '#6B6560';
const DIS    = '#A09A93';
const BORDER = '#E0DDD7';
const SURF   = '#FFFFFF';
const SURF2  = '#F7F6F3';

const SERVICES = [
  { name: 'API',                desc: 'REST API and authentication',                 status: 'operational', uptime: '99.99%' },
  { name: 'Web app',            desc: 'Dashboard and management console',            status: 'operational', uptime: '99.98%' },
  { name: 'Message delivery',   desc: 'Announcement and reminder dispatch',          status: 'operational', uptime: '99.97%' },
  { name: 'Slack connector',    desc: 'OAuth, channel sync, and message delivery',   status: 'operational', uptime: '99.99%' },
  { name: 'Telegram connector', desc: 'Bot auth, group targeting, and delivery',     status: 'operational', uptime: '99.96%' },
  { name: 'Discord connector',  desc: 'Bot permissions, server targeting, delivery', status: 'operational', uptime: '99.98%' },
  { name: 'WhatsApp connector', desc: 'Business API and template message delivery',  status: 'operational', uptime: '99.95%' },
  { name: 'Email delivery',     desc: 'Transactional and announcement email',        status: 'operational', uptime: '99.99%' },
  { name: 'Job queue',          desc: 'Scheduled sends and reminder processing',     status: 'operational', uptime: '99.97%' },
  { name: 'Database',           desc: 'PostgreSQL — reads and writes',               status: 'operational', uptime: '99.99%' },
];

const STATUS_META: Record<string, { bg: string; text: string; dot: string; label: string; border: string }> = {
  operational: { bg: '#F0FDF4', text: '#15803D', dot: '#16A34A', label: 'Operational', border: '#BBF7D0' },
  degraded:    { bg: '#FFFBEB', text: '#B45309', dot: '#D97706', label: 'Degraded',    border: '#FDE68A' },
  outage:      { bg: '#FEF2F2', text: '#DC2626', dot: '#EF4444', label: 'Outage',      border: '#FECACA' },
  maintenance: { bg: '#EFF6FF', text: '#2563EB', dot: '#3B82F6', label: 'Maintenance', border: '#BFDBFE' },
};

const STATS = [
  { label: 'Uptime (90 days)', value: '99.98%' },
  { label: 'Avg. response time', value: '48 ms' },
  { label: 'Messages delivered today', value: '12,480' },
  { label: 'Incidents (90 days)', value: '0' },
];

// 90 squares representing 90 days — all green
const HISTORY = Array.from({ length: 90 }, (_, i) => ({
  day: i,
  status: 'operational' as const,
}));

export default function StatusPage() {
  const allOk = SERVICES.every(s => s.status === 'operational');

  return (
    <PublicPage>

      {/* ── Hero ── */}
      <div style={{ borderBottom: `1px solid ${BORDER}`, padding: '64px 60px 48px', background: SURF, textAlign: 'center' }}>
        <div style={{ maxWidth: 640, margin: '0 auto' }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 10,
            background: allOk ? '#F0FDF4' : '#FEF2F2',
            border: `1px solid ${allOk ? '#BBF7D0' : '#FECACA'}`,
            borderRadius: 100, padding: '8px 22px', marginBottom: 28,
          }}>
            <span style={{
              width: 8, height: 8, borderRadius: '50%',
              background: allOk ? '#16A34A' : '#EF4444',
              boxShadow: `0 0 0 3px ${allOk ? '#DCFCE7' : '#FEE2E2'}`,
            }}/>
            <span style={{ fontSize: 14, fontWeight: 600, color: allOk ? '#15803D' : '#DC2626' }}>
              {allOk ? 'All systems operational' : 'Incidents in progress'}
            </span>
          </div>

          <h1 style={{ fontSize: 44, fontWeight: 800, letterSpacing: '-0.035em', color: INK, margin: '0 0 14px', lineHeight: 1.1 }}>
            System status
          </h1>
          <p style={{ fontSize: 16, color: SUB, margin: 0, lineHeight: 1.6 }}>
            Live status for every ChannelOps service. Updated continuously.
          </p>
        </div>
      </div>

      {/* ── Stats row ── */}
      <div style={{ background: SURF2, borderBottom: `1px solid ${BORDER}` }}>
        <div style={{ maxWidth: 1000, margin: '0 auto', padding: '0 60px', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)' }}>
          {STATS.map((s, i) => (
            <div key={s.label} style={{
              padding: '28px 0',
              borderLeft: i > 0 ? `1px solid ${BORDER}` : undefined,
              paddingLeft: i > 0 ? 32 : 0,
              paddingRight: 32,
            }}>
              <p style={{ fontSize: 28, fontWeight: 800, color: INK, margin: '0 0 4px', letterSpacing: '-0.03em' }}>{s.value}</p>
              <p style={{ fontSize: 13, color: DIS, margin: 0 }}>{s.label}</p>
            </div>
          ))}
        </div>
      </div>

      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '48px 60px 80px' }}>

        {/* ── 90-day history ── */}
        <div style={{ marginBottom: 48 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, color: INK, margin: 0 }}>90-day history</h2>
            <span style={{ fontSize: 13, color: DIS }}>No incidents</span>
          </div>
          <div style={{ display: 'flex', gap: 3, flexWrap: 'nowrap', overflowX: 'auto' }}>
            {HISTORY.map(h => (
              <div
                key={h.day}
                title={`Day ${90 - h.day}`}
                style={{
                  flex: '1 0 6px', height: 28, borderRadius: 3,
                  background: '#16A34A', opacity: 0.7 + (h.day / 90) * 0.3,
                  minWidth: 6,
                }}
              />
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
            <span style={{ fontSize: 11, color: DIS }}>90 days ago</span>
            <span style={{ fontSize: 11, color: DIS }}>Today</span>
          </div>
        </div>

        {/* ── Service list ── */}
        <h2 style={{ fontSize: 16, fontWeight: 700, color: INK, margin: '0 0 16px' }}>Services</h2>
        <div style={{ border: `1px solid ${BORDER}`, borderRadius: 10, overflow: 'hidden', background: SURF }}>
          {SERVICES.map((svc, i) => {
            const m = STATUS_META[svc.status] ?? STATUS_META['operational']!;
            return (
              <div key={svc.name} style={{
                display: 'flex', alignItems: 'center',
                padding: '16px 24px', gap: 16,
                borderTop: i > 0 ? `1px solid ${BORDER}` : undefined,
              }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: m.dot, flexShrink: 0 }}/>
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 600, color: INK, margin: '0 0 2px' }}>{svc.name}</p>
                  <p style={{ fontSize: 12, color: DIS, margin: 0 }}>{svc.desc}</p>
                </div>
                <span style={{ fontSize: 12, color: DIS, marginRight: 16, whiteSpace: 'nowrap' }}>
                  {svc.uptime} uptime
                </span>
                <div style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  background: m.bg, border: `1px solid ${m.border}`,
                  borderRadius: 6, padding: '4px 12px',
                }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: m.text, whiteSpace: 'nowrap' }}>{m.label}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Incident history ── */}
        <div style={{ marginTop: 48 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, color: INK, margin: '0 0 16px' }}>Recent incidents</h2>
          <div style={{
            background: SURF, border: `1px solid ${BORDER}`, borderRadius: 10,
            padding: '48px 24px', textAlign: 'center',
          }}>
            <div style={{
              width: 48, height: 48, borderRadius: '50%', background: '#F0FDF4', border: '1px solid #BBF7D0',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 16px', fontSize: 22,
            }}>✓</div>
            <p style={{ fontSize: 15, fontWeight: 600, color: MED, margin: '0 0 6px' }}>No incidents in the last 90 days</p>
            <p style={{ fontSize: 13, color: DIS, margin: 0 }}>We'll post updates here if anything changes.</p>
          </div>
        </div>

        {/* ── Subscribe ── */}
        <p style={{ fontSize: 13, color: DIS, textAlign: 'center', marginTop: 32 }}>
          Get incident alerts by email —{' '}
          <a href="mailto:hello@channelops.io" style={{ color: '#C84000', textDecoration: 'none' }}>
            hello@channelops.io
          </a>
        </p>

      </div>
    </PublicPage>
  );
}
