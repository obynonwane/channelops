'use client';

import { useEffect, useState } from 'react';
import { smsRegistration, type SmsRegistration } from '../../../../lib/api';

const VERTICALS = [
  'Agriculture',
  'Communication',
  'Construction',
  'Education',
  'Energy',
  'Entertainment',
  'Financial',
  'Gambling',
  'General',
  'Government',
  'Healthcare',
  'Hospitality',
  'Human Resources',
  'Insurance',
  'Legal',
  'Manufacturing',
  'Media',
  'NGO',
  'Real Estate',
  'Retail',
  'Technology',
  'Transportation',
];

const USE_CASES = [
  { value: 'MIXED', label: 'Mixed — general business messaging' },
  { value: 'MARKETING', label: 'Marketing — promotions, offers' },
  { value: 'ACCOUNT_NOTIFICATION', label: 'Account notifications' },
  { value: 'CUSTOMER_CARE', label: 'Customer care' },
  { value: 'DELIVERY_NOTIFICATION', label: 'Delivery notifications' },
  { value: 'FRAUD_ALERT', label: 'Fraud alerts' },
  { value: 'HIGHER_EDUCATION', label: 'Higher education' },
  { value: 'LOW_VOLUME', label: 'Low volume mixed' },
  { value: 'POLLING_VOTING', label: 'Polling and voting' },
  { value: 'PUBLIC_SERVICE_ANNOUNCEMENT', label: 'Public service announcements' },
  { value: 'SECURITY_ALERT', label: 'Security alerts' },
];

function statusBadge(status: string): React.CSSProperties {
  return {
    display: 'inline-block',
    padding: '3px 10px',
    borderRadius: 20,
    fontSize: 12,
    fontWeight: 600,
    background:
      status === 'approved'
        ? '#dcfce7'
        : status === 'pending'
          ? '#fef3c7'
          : status === 'failed'
            ? '#fee2e2'
            : '#f1f5f9',
    color:
      status === 'approved'
        ? '#166534'
        : status === 'pending'
          ? '#92400e'
          : status === 'failed'
            ? '#991b1b'
            : '#64748b',
  };
}

const S: Record<string, React.CSSProperties> = {
  page: { maxWidth: 720 },
  heading: { fontSize: 22, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 },
  sub: { fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 32 },
  card: {
    background: 'var(--color-surface)',
    border: '1px solid var(--color-border)',
    borderRadius: 12,
    padding: 28,
    marginBottom: 24,
  },
  stepRow: { display: 'flex', alignItems: 'center', gap: 0, marginBottom: 28 },
  stepItem: { display: 'flex', alignItems: 'center', gap: 10, flex: 1 },
  stepCircle: {
    width: 32,
    height: 32,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 13,
    fontWeight: 700,
    flexShrink: 0,
  },
  stepLine: { flex: 1, height: 2, background: 'var(--color-border)', margin: '0 8px' },
  label: { fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 6, display: 'block' },
  input: {
    width: '100%',
    padding: '9px 12px',
    fontSize: 13,
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    background: 'var(--color-surface)',
    color: 'var(--color-text)',
    outline: 'none',
    boxSizing: 'border-box',
  },
  select: {
    width: '100%',
    padding: '9px 12px',
    fontSize: 13,
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    background: 'var(--color-surface)',
    color: 'var(--color-text)',
    outline: 'none',
    cursor: 'pointer',
  },
  textarea: {
    width: '100%',
    padding: '9px 12px',
    fontSize: 13,
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    background: 'var(--color-surface)',
    color: 'var(--color-text)',
    outline: 'none',
    resize: 'vertical',
    minHeight: 80,
    boxSizing: 'border-box',
  },
  fieldRow: { marginBottom: 16 },
  btn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '9px 18px',
    fontSize: 13,
    fontWeight: 600,
    borderRadius: 8,
    border: 'none',
    cursor: 'pointer',
    background: 'var(--color-brand-ink)',
    color: '#fff',
  },
  btnSecondary: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '9px 18px',
    fontSize: 13,
    fontWeight: 600,
    borderRadius: 8,
    border: '1px solid var(--color-border)',
    cursor: 'pointer',
    background: 'var(--color-surface)',
    color: 'var(--color-text)',
  },
  error: {
    fontSize: 13,
    color: '#dc2626',
    background: '#fee2e2',
    borderRadius: 8,
    padding: '10px 14px',
    marginTop: 12,
  },
  info: { fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.6 },
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  modal: {
    background: 'var(--color-surface)',
    borderRadius: 14,
    padding: 28,
    width: '100%',
    maxWidth: 520,
    maxHeight: '90vh',
    overflowY: 'auto',
    boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
  },
  modalTitle: { fontSize: 18, fontWeight: 700, color: 'var(--color-text)', marginBottom: 20 },
  btnRow: { display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 },
  radioGroup: { display: 'flex', gap: 16 },
  radioItem: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 },
  checkRow: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 16,
    fontSize: 13,
    color: 'var(--color-text-secondary)',
  },
};

function StepIndicator({ brandStatus, campaignStatus }: { brandStatus: string; campaignStatus: string }) {
  const brandDone = brandStatus === 'approved';
  const campaignDone = campaignStatus === 'approved';
  const brandPending = ['pending', 'draft'].includes(brandStatus) && !brandDone;
  const campaignPending = campaignStatus === 'pending' && !campaignDone;

  function Circle({ done, active, num }: { done: boolean; active: boolean; num: number }) {
    const bg = done ? '#22c55e' : active ? 'var(--color-brand)' : 'var(--color-border)';
    const color = done || active ? '#fff' : 'var(--color-text-disabled)';
    return <div style={{ ...S.stepCircle, background: bg, color }}>{done ? '✓' : num}</div>;
  }

  return (
    <div style={S.stepRow}>
      <div style={S.stepItem}>
        <Circle done={brandDone} active={brandPending || brandStatus === 'unregistered'} num={1} />
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>Brand</span>
      </div>
      <div style={S.stepLine} />
      <div style={S.stepItem}>
        <Circle
          done={campaignDone}
          active={campaignPending || (brandDone && campaignStatus === 'unregistered')}
          num={2}
        />
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>Campaign</span>
      </div>
      <div style={S.stepLine} />
      <div style={S.stepItem}>
        <Circle done={campaignDone} active={false} num={3} />
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>Active</span>
      </div>
    </div>
  );
}

type BrandForm = {
  legalName: string;
  ein: string;
  brandType: 'STANDARD' | 'STARTER';
  vertical: string;
  websiteUrl: string;
};
type CampaignForm = {
  useCase: string;
  description: string;
  sampleMessage1: string;
  sampleMessage2: string;
  agreed: boolean;
};

export default function SmsRegistrationPage() {
  const [reg, setReg] = useState<SmsRegistration | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [checkingBrand, setCheckingBrand] = useState(false);
  const [checkingCampaign, setCheckingCampaign] = useState(false);
  const [showBrandModal, setShowBrandModal] = useState(false);
  const [showCampaignModal, setShowCampaignModal] = useState(false);
  const [brandForm, setBrandForm] = useState<BrandForm>({
    legalName: '',
    ein: '',
    brandType: 'STANDARD',
    vertical: 'TECHNOLOGY',
    websiteUrl: '',
  });
  const [campaignForm, setCampaignForm] = useState<CampaignForm>({
    useCase: 'MIXED',
    description: '',
    sampleMessage1: '',
    sampleMessage2: '',
    agreed: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    try {
      const data = await smsRegistration.get();
      setReg(data);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to load';
      // A 404-style "no registration yet" is handled by the API returning brandStatus: 'unregistered'.
      // Any other error (503 = credentials not configured, 500 = server error) should be surfaced.
      if (msg.toLowerCase().includes('not found') || msg.includes('404')) {
        setReg({ brandStatus: 'unregistered', campaignStatus: 'unregistered' });
      } else {
        setLoadError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleBrandSubmit() {
    setError(null);
    setSubmitting(true);
    try {
      await smsRegistration.submitBrand(brandForm);
      setShowBrandModal(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckBrand() {
    setError(null);
    setCheckingBrand(true);
    try {
      await smsRegistration.checkBrand();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check status. Please try again.');
    } finally {
      setCheckingBrand(false);
    }
  }

  async function handleCampaignSubmit() {
    setError(null);
    setSubmitting(true);
    try {
      await smsRegistration.submitCampaign(campaignForm);
      setShowCampaignModal(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckCampaign() {
    setError(null);
    setCheckingCampaign(true);
    try {
      await smsRegistration.checkCampaign();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check status. Please try again.');
    } finally {
      setCheckingCampaign(false);
    }
  }

  if (loading)
    return (
      <div style={S.page}>
        <p style={S.info}>Loading…</p>
      </div>
    );

  if (loadError) {
    return (
      <div style={S.page}>
        <h1 style={S.heading}>SMS Registration (US 10DLC)</h1>
        <div style={{ background: '#FEF3C7', border: '1px solid #FCD34D', borderRadius: 10, padding: '16px 20px' }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>⚠️ Not configured</div>
          <div style={{ fontSize: 13, color: '#92400E', marginBottom: 8 }}>{loadError}</div>
          <div style={{ fontSize: 13, color: '#92400E' }}>
            Contact your administrator to set up the TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN environment variables.
          </div>
        </div>
      </div>
    );
  }

  const brandStatus = reg?.brandStatus ?? 'unregistered';
  const campaignStatus = reg?.campaignStatus ?? 'unregistered';
  const fully = brandStatus === 'approved' && campaignStatus === 'approved';

  return (
    <div style={S.page}>
      <h1 style={S.heading}>SMS Registration (US 10DLC)</h1>
      <p style={S.sub}>
        To send SMS to US numbers at scale, carriers require A2P 10DLC brand and campaign registration. Unregistered
        traffic is often filtered or blocked.
      </p>

      <div style={S.card}>
        <StepIndicator brandStatus={brandStatus} campaignStatus={campaignStatus} />

        {/* Fully complete */}
        {fully && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
              <span style={{ fontSize: 24 }}>✅</span>
              <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--color-text)' }}>
                SMS Registration Complete
              </span>
            </div>
            <p style={{ ...S.info, marginBottom: 20 }}>
              Your brand and campaign are registered. Messages are delivered at full carrier throughput.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div style={{ padding: 16, background: 'var(--color-surface-subtle)', borderRadius: 8 }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--color-text-disabled)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    marginBottom: 6,
                  }}
                >
                  Brand
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', marginBottom: 4 }}>
                  {reg?.legalName}
                </div>
                <span style={statusBadge('approved')}>Approved</span>
              </div>
              <div style={{ padding: 16, background: 'var(--color-surface-subtle)', borderRadius: 8 }}>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--color-text-disabled)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    marginBottom: 6,
                  }}
                >
                  Campaign
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', marginBottom: 4 }}>
                  {reg?.useCase}
                </div>
                <span style={statusBadge('approved')}>Approved</span>
              </div>
            </div>
          </div>
        )}

        {/* Brand unregistered */}
        {!fully && brandStatus === 'unregistered' && (
          <div>
            <p style={{ ...S.info, marginBottom: 20 }}>
              Start by registering your company brand with US carriers. You will need your legal company name, tax ID
              (EIN), and business website.
            </p>
            <button style={S.btn} onClick={() => setShowBrandModal(true)}>
              Register your brand →
            </button>
          </div>
        )}

        {/* Brand pending / draft */}
        {!fully && (brandStatus === 'pending' || brandStatus === 'draft') && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <span style={{ fontSize: 20 }}>⏳</span>
              <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>
                Brand Registration — Pending Review
              </span>
            </div>
            <p style={{ ...S.info, marginBottom: 8 }}>
              Submitted{reg?.brandSubmittedAt ? ' on ' + new Date(reg.brandSubmittedAt).toLocaleDateString() : ''}.
              Carrier review typically takes 3–5 business days.
            </p>
            <p style={{ ...S.info, marginBottom: 20 }}>
              Company: <strong>{reg?.legalName}</strong>
            </p>
            <button style={S.btnSecondary} onClick={handleCheckBrand} disabled={checkingBrand}>
              {checkingBrand ? 'Checking…' : 'Check status'}
            </button>
          </div>
        )}

        {/* Brand failed */}
        {!fully && brandStatus === 'failed' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <span style={{ fontSize: 20 }}>❌</span>
              <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>
                Brand Registration — Failed
              </span>
            </div>
            {reg?.brandFailureReason && <div style={S.error}>{reg.brandFailureReason}</div>}
            <p style={{ ...S.info, marginTop: 12, marginBottom: 20 }}>
              Review the reason above and correct any issues, then re-submit.
            </p>
            <button style={S.btn} onClick={() => setShowBrandModal(true)}>
              Re-submit brand →
            </button>
          </div>
        )}

        {/* Brand approved, campaign unregistered */}
        {!fully && brandStatus === 'approved' && campaignStatus === 'unregistered' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <span style={{ fontSize: 20 }}>✅</span>
              <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>
                Brand Registration — Approved
              </span>
            </div>
            <p style={{ ...S.info, marginBottom: 20 }}>
              Your brand is registered. Next step: register your SMS campaign to define your message use case.
            </p>
            <button style={S.btn} onClick={() => setShowCampaignModal(true)}>
              Register campaign →
            </button>
          </div>
        )}

        {/* Campaign pending */}
        {!fully && brandStatus === 'approved' && campaignStatus === 'pending' && (
          <div>
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <span>✅</span>
                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>Brand — Approved</span>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <span style={{ fontSize: 20 }}>⏳</span>
              <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>
                Campaign Registration — Under Review
              </span>
            </div>
            <p style={{ ...S.info, marginBottom: 20 }}>
              Submitted{reg?.campaignSubmittedAt ? ' on ' + new Date(reg.campaignSubmittedAt).toLocaleDateString() : ''}
              . Approval typically takes 1–3 business days.
            </p>
            <button style={S.btnSecondary} onClick={handleCheckCampaign} disabled={checkingCampaign}>
              {checkingCampaign ? 'Checking…' : 'Check status'}
            </button>
          </div>
        )}

        {/* Campaign failed */}
        {!fully && brandStatus === 'approved' && campaignStatus === 'failed' && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <span style={{ fontSize: 20 }}>❌</span>
              <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)' }}>
                Campaign Registration — Failed
              </span>
            </div>
            {reg?.campaignFailureReason && <div style={S.error}>{reg.campaignFailureReason}</div>}
            <p style={{ ...S.info, marginTop: 12, marginBottom: 20 }}>
              Review the feedback and re-submit your campaign.
            </p>
            <button style={S.btn} onClick={() => setShowCampaignModal(true)}>
              Re-submit campaign →
            </button>
          </div>
        )}
      </div>

      {/* Brand Modal */}
      {showBrandModal && (
        <div
          style={S.overlay}
          onClick={() => {
            setShowBrandModal(false);
            setError(null);
          }}
        >
          <div style={S.modal} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <div style={{ ...S.modalTitle, marginBottom: 0 }}>Register your brand</div>
              <button
                onClick={() => {
                  setShowBrandModal(false);
                  setError(null);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 20,
                  color: 'var(--color-text-secondary)',
                  lineHeight: 1,
                  padding: '0 4px',
                }}
              >
                ×
              </button>
            </div>

            <div style={S.fieldRow}>
              <label style={S.label}>Legal company name *</label>
              <input
                style={S.input}
                value={brandForm.legalName}
                onChange={(e) => setBrandForm((f) => ({ ...f, legalName: e.target.value }))}
                placeholder="Acme Inc."
              />
            </div>

            <div style={S.fieldRow}>
              <label style={S.label}>EIN / Tax ID *</label>
              <input
                style={S.input}
                value={brandForm.ein}
                onChange={(e) => setBrandForm((f) => ({ ...f, ein: e.target.value }))}
                placeholder="12-3456789"
              />
              <span style={{ fontSize: 11, color: 'var(--color-text-disabled)', marginTop: 4, display: 'block' }}>
                Format: XX-XXXXXXX. Find it on your IRS documents or company registration paperwork.
              </span>
            </div>

            <div style={S.fieldRow}>
              <label style={S.label}>Brand type *</label>
              <div style={S.radioGroup}>
                {(['STANDARD', 'STARTER'] as const).map((t) => (
                  <label key={t} style={S.radioItem}>
                    <input
                      type="radio"
                      name="brandType"
                      value={t}
                      checked={brandForm.brandType === t}
                      onChange={() => setBrandForm((f) => ({ ...f, brandType: t }))}
                    />
                    {t === 'STANDARD' ? 'Standard (recommended)' : 'Starter — low volume'}
                  </label>
                ))}
              </div>
            </div>

            <div style={S.fieldRow}>
              <label style={S.label}>Business category *</label>
              <select
                style={S.select}
                value={brandForm.vertical}
                onChange={(e) => setBrandForm((f) => ({ ...f, vertical: e.target.value }))}
              >
                {VERTICALS.map((v) => (
                  <option key={v} value={v.toUpperCase().replace(/ /g, '_')}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div style={S.fieldRow}>
              <label style={S.label}>Website URL *</label>
              <input
                style={S.input}
                value={brandForm.websiteUrl}
                onChange={(e) => setBrandForm((f) => ({ ...f, websiteUrl: e.target.value }))}
                placeholder="https://example.com"
              />
            </div>

            {error && <div style={S.error}>{error}</div>}

            <div style={S.btnRow}>
              <button
                style={S.btnSecondary}
                onClick={() => {
                  setShowBrandModal(false);
                  setError(null);
                }}
              >
                Cancel
              </button>
              <button
                style={S.btn}
                onClick={handleBrandSubmit}
                disabled={submitting || !brandForm.legalName || !brandForm.ein || !brandForm.websiteUrl}
              >
                {submitting ? 'Submitting…' : 'Submit brand registration'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Campaign Modal */}
      {showCampaignModal && (
        <div
          style={S.overlay}
          onClick={() => {
            setShowCampaignModal(false);
            setError(null);
          }}
        >
          <div style={S.modal} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <div style={{ ...S.modalTitle, marginBottom: 0 }}>Register SMS campaign</div>
              <button
                onClick={() => {
                  setShowCampaignModal(false);
                  setError(null);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 20,
                  color: 'var(--color-text-secondary)',
                  lineHeight: 1,
                  padding: '0 4px',
                }}
              >
                ×
              </button>
            </div>

            <div style={S.fieldRow}>
              <label style={S.label}>Use case *</label>
              <select
                style={S.select}
                value={campaignForm.useCase}
                onChange={(e) => setCampaignForm((f) => ({ ...f, useCase: e.target.value }))}
              >
                {USE_CASES.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>

            <div style={S.fieldRow}>
              <label style={S.label}>
                Campaign description *{' '}
                <span style={{ fontWeight: 400, color: 'var(--color-text-disabled)' }}>(shown to carriers)</span>
              </label>
              <textarea
                style={S.textarea}
                value={campaignForm.description}
                onChange={(e) => setCampaignForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Describe what messages you send, who receives them, and how they opt in."
                maxLength={4096}
              />
              <span style={{ fontSize: 11, color: 'var(--color-text-disabled)', display: 'block', marginTop: 4 }}>
                {campaignForm.description.length}/4096
              </span>
            </div>

            <div style={S.fieldRow}>
              <label style={S.label}>Sample message 1 *</label>
              <textarea
                style={{ ...S.textarea, minHeight: 60 }}
                value={campaignForm.sampleMessage1}
                onChange={(e) => setCampaignForm((f) => ({ ...f, sampleMessage1: e.target.value }))}
                placeholder="Hello {{name}}, your report is ready. Reply STOP to unsubscribe."
              />
            </div>

            <div style={S.fieldRow}>
              <label style={S.label}>Sample message 2 *</label>
              <textarea
                style={{ ...S.textarea, minHeight: 60 }}
                value={campaignForm.sampleMessage2}
                onChange={(e) => setCampaignForm((f) => ({ ...f, sampleMessage2: e.target.value }))}
                placeholder="Reminder: your renewal is due on {{date}}. Reply STOP to unsubscribe."
              />
            </div>

            <div style={S.checkRow}>
              <input
                type="checkbox"
                id="optout"
                checked={campaignForm.agreed}
                onChange={(e) => setCampaignForm((f) => ({ ...f, agreed: e.target.checked }))}
                style={{ marginTop: 2 }}
              />
              <label htmlFor="optout">
                All messages include opt-out instructions (e.g. "Reply STOP to unsubscribe")
              </label>
            </div>

            {error && <div style={S.error}>{error}</div>}

            <div style={S.btnRow}>
              <button
                style={S.btnSecondary}
                onClick={() => {
                  setShowCampaignModal(false);
                  setError(null);
                }}
              >
                Cancel
              </button>
              <button
                style={S.btn}
                onClick={handleCampaignSubmit}
                disabled={
                  submitting ||
                  !campaignForm.description ||
                  !campaignForm.sampleMessage1 ||
                  !campaignForm.sampleMessage2 ||
                  !campaignForm.agreed
                }
              >
                {submitting ? 'Submitting…' : 'Submit campaign'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
