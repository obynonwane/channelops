import { PublicPage } from '../../components/PublicLayout';
import { SUPPORT_EMAIL } from '@/lib/support-email';

const INK = '#0F0E0C';
const MED = '#3D3B38';
const SUB = '#6B6560';
const DIS = '#A09A93';
const BORDER = '#E0DDD7';
const SURF = '#FFFFFF';
const ACCENT = '#C84000';

const CONTACT_EMAIL = SUPPORT_EMAIL;

const TOPICS = [
  {
    title: 'Questions about ChannelOps',
    body: 'Pricing, how a feature works, or help getting your first message out. Write to us and a person will reply.',
  },
  {
    title: 'A message you do not want',
    body: 'Every announcement email sent through ChannelOps has an Unsubscribe link at the bottom. Use it and that sender will not email you again. If a message looks like spam or abuse, write to us and attach it.',
  },
  {
    title: 'Your account or data',
    body: 'To change, export or delete what we hold about you, write from the address on your account so we can check it is you.',
  },
];

export default function ContactPage() {
  return (
    <PublicPage>
      <div style={{ borderBottom: `1px solid ${BORDER}`, padding: '56px 60px 40px', background: SURF }}>
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          <p
            style={{
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: ACCENT,
              marginBottom: 12,
            }}
          >
            Contact
          </p>
          <h1
            style={{
              fontSize: 40,
              fontWeight: 800,
              letterSpacing: '-0.03em',
              color: INK,
              margin: '0 0 10px',
              lineHeight: 1.1,
            }}
          >
            Contact us
          </h1>
          <p style={{ fontSize: 16, color: SUB, margin: 0, maxWidth: 560, lineHeight: 1.6 }}>
            We read every message. Email is the best way to reach us.
          </p>
        </div>
      </div>

      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '56px 60px 80px' }}>
        <div style={{ maxWidth: 680, display: 'flex', flexDirection: 'column', gap: 40 }}>
          <div style={{ background: SURF, border: `1px solid ${BORDER}`, borderRadius: 8, padding: '20px 24px' }}>
            <p style={{ fontSize: 13, fontWeight: 600, color: INK, margin: '0 0 6px' }}>Email</p>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              style={{ fontSize: 18, fontWeight: 700, color: ACCENT, textDecoration: 'none' }}
            >
              {CONTACT_EMAIL}
            </a>
          </div>

          {TOPICS.map((topic) => (
            <div key={topic.title}>
              <h2
                style={{
                  fontSize: 20,
                  fontWeight: 700,
                  color: INK,
                  letterSpacing: '-0.02em',
                  margin: '0 0 14px',
                  paddingBottom: 14,
                  borderBottom: `1px solid ${BORDER}`,
                }}
              >
                {topic.title}
              </h2>
              <p style={{ fontSize: 15, color: MED, lineHeight: 1.8, margin: 0 }}>{topic.body}</p>
            </div>
          ))}

          <p style={{ fontSize: 13, color: DIS, margin: 0 }}>
            See also our{' '}
            <a href="/privacy" style={{ color: ACCENT, textDecoration: 'none' }}>
              Privacy policy
            </a>{' '}
            and{' '}
            <a href="/terms" style={{ color: ACCENT, textDecoration: 'none' }}>
              Terms of service
            </a>
            .
          </p>
        </div>
      </div>
    </PublicPage>
  );
}
