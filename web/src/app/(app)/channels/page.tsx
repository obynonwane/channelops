'use client';

import ChannelStatus from '../../../components/ChannelStatus';
import { SharedTag } from '../../../components/SharedTag';
import { Suspense, useEffect, useState } from 'react';
import AudiencePicker from '@/components/AudiencePicker';
import ChannelFilters, { type ChannelFilterValues } from '@/components/ChannelFilters';
import ShowMore from '@/components/ShowMore';
import { usePagedList } from '@/lib/use-paged-list';
import ChannelAudiences from '@/components/ChannelAudiences';
import PartnerRepliesBulk from '@/components/PartnerRepliesBulk';
import PartnerRepliesHelp from '@/components/PartnerRepliesHelp';
import PartnerRepliesSwitch from '@/components/PartnerRepliesSwitch';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { RemoveControl } from '../../../components/ConnectionChannels';
import { canRemoveChannel, removeChannelOf } from '../../../lib/remove-channel';
import {
  auth,
  channels as api,
  csvImport,
  smsRegistration,
  type Channel,
  type ImportResult,
  type SmsRegistration,
} from '../../../lib/api';
import { allAudiences } from '../../../lib/all-audiences';
import { useSpace } from '../../../contexts/SpaceContext';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../../../lib/platform';
import { PlatformWithWorkspace } from '../../../components/PlatformWithWorkspace';
import { PageHeader } from '../../../components/PageHeader';
import { ActiveSpaceLine } from '../../../components/ActiveSpaceLine';
import { useCanRunActiveSpace } from '../../../lib/use-can-run-space';
import { ChannelEnvControl } from '../../../components/ChannelEnvControl';
import { WhatIsThis } from '../../../components/WhatIsThis';
import { EmptyState } from '../../../components/EmptyState';
import { PageContainer } from '../../../components/PageContainer';
import { UnplacedChannels } from '../../../components/UnplacedChannels';

type AddContactsTab = 'email' | 'phone' | 'csv';
type CsvImportType = 'email-channels' | 'sms-channels';

type EmailRow = { email: string; name: string; partnerName: string };
type PhoneRow = { phone: string; name: string; partnerName: string };

function ResultSummary({ result, noun, onClose }: { result: ImportResult; noun: string; onClose: () => void }) {
  return (
    <>
      <div
        style={{
          background: 'var(--color-surface-subtle)',
          border: '1px solid var(--color-border)',
          borderRadius: 8,
          padding: '14px 16px',
          marginBottom: 16,
        }}
      >
        <p style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600 }}>
          {result.imported} {noun}
          {result.imported !== 1 ? 's' : ''} added
        </p>
        {result.skipped > 0 && (
          <p style={{ margin: '0 0 4px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
            {result.skipped} skipped
          </p>
        )}
        {result.errors.length > 0 && (
          <ul style={{ margin: '8px 0 0', paddingLeft: 16, fontSize: 12, color: '#f87171' }}>
            {result.errors.slice(0, 5).map((e, i) => (
              <li key={i}>{e}</li>
            ))}
            {result.errors.length > 5 && <li>…and {result.errors.length - 5} more</li>}
          </ul>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          onClick={onClose}
          style={{
            padding: '8px 18px',
            borderRadius: 7,
            fontSize: 13,
            fontWeight: 600,
            background: '#C84000',
            border: 'none',
            color: '#fff',
            cursor: 'pointer',
          }}
        >
          Done
        </button>
      </div>
    </>
  );
}

function AddContactsModal({
  spaceId,
  onClose,
  onDone,
}: {
  spaceId: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [tab, setTab] = useState<AddContactsTab>('email');
  const [result, setResult] = useState<ImportResult | null>(null);

  // email tab
  const [emailRows, setEmailRows] = useState<EmailRow[]>([{ email: '', name: '', partnerName: '' }]);
  const [audienceNames, setAudienceNames] = useState<string[]>([]);
  const noAudience = audienceNames.length === 0;
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailErr, setEmailErr] = useState('');

  // phone tab
  const [phoneRows, setPhoneRows] = useState<PhoneRow[]>([{ phone: '', name: '', partnerName: '' }]);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneErr, setPhoneErr] = useState('');

  // csv tab
  const [csvType, setCsvType] = useState<CsvImportType>('email-channels');
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvErr, setCsvErr] = useState('');

  function switchTab(t: AddContactsTab) {
    setTab(t);
    setResult(null);
    setEmailErr('');
    setPhoneErr('');
    setCsvErr('');
  }

  // ── Email helpers ────────────────────────────────────────────────────────────
  function addEmailRow() {
    setEmailRows((p) => [...p, { email: '', name: '', partnerName: '' }]);
  }
  function removeEmailRow(i: number) {
    setEmailRows((p) => p.filter((_, j) => j !== i));
  }
  function updateEmailRow(i: number, f: keyof EmailRow, v: string) {
    setEmailRows((p) => p.map((r, j) => (j === i ? { ...r, [f]: v } : r)));
  }
  const validEmails = emailRows.filter((r) => r.email.trim() && r.email.includes('@'));

  async function submitEmails() {
    if (!spaceId) {
      setEmailErr('No active space.');
      return;
    }
    if (validEmails.length === 0) {
      setEmailErr('Enter at least one valid email address.');
      return;
    }
    setEmailBusy(true);
    setEmailErr('');
    try {
      const res = await csvImport.addEmailContacts(
        spaceId,
        validEmails.map((r) => ({
          email: r.email.trim(),
          ...(r.name.trim() ? { name: r.name.trim() } : {}),
          ...(r.partnerName.trim() ? { partnerName: r.partnerName.trim() } : {}),
        })),
        audienceNames,
      );
      setResult(res);
      if (res.imported > 0) onDone();
    } catch (e) {
      setEmailErr(e instanceof Error ? e.message : 'Failed.');
    } finally {
      setEmailBusy(false);
    }
  }

  // ── Phone helpers ────────────────────────────────────────────────────────────
  function addPhoneRow() {
    setPhoneRows((p) => [...p, { phone: '', name: '', partnerName: '' }]);
  }
  function removePhoneRow(i: number) {
    setPhoneRows((p) => p.filter((_, j) => j !== i));
  }
  function updatePhoneRow(i: number, f: keyof PhoneRow, v: string) {
    setPhoneRows((p) => p.map((r, j) => (j === i ? { ...r, [f]: v } : r)));
  }
  const validPhones = phoneRows.filter((r) => r.phone.trim().replace(/\D/g, '').length >= 7);

  async function submitPhones() {
    if (!spaceId) {
      setPhoneErr('No active space.');
      return;
    }
    if (validPhones.length === 0) {
      setPhoneErr('Enter at least one phone number (minimum 7 digits).');
      return;
    }
    setPhoneBusy(true);
    setPhoneErr('');
    try {
      const res = await csvImport.addSmsContacts(
        spaceId,
        validPhones.map((r) => ({
          phone: r.phone.trim(),
          ...(r.name.trim() ? { name: r.name.trim() } : {}),
          ...(r.partnerName.trim() ? { partnerName: r.partnerName.trim() } : {}),
        })),
        audienceNames,
      );
      setResult(res);
      if (res.imported > 0) onDone();
    } catch (e) {
      setPhoneErr(e instanceof Error ? e.message : 'Failed.');
    } finally {
      setPhoneBusy(false);
    }
  }

  // ── CSV helpers ──────────────────────────────────────────────────────────────
  async function submitCsv() {
    if (!csvFile) {
      setCsvErr('Choose a CSV file first.');
      return;
    }
    if (!spaceId) {
      setCsvErr('No active space.');
      return;
    }
    setCsvBusy(true);
    setCsvErr('');
    try {
      const res =
        csvType === 'email-channels'
          ? await csvImport.emailChannels(spaceId, csvFile, audienceNames)
          : await csvImport.smsChannels(spaceId, csvFile, audienceNames);
      setResult(res);
      if (res.imported > 0) onDone();
    } catch (e) {
      setCsvErr(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setCsvBusy(false);
    }
  }

  const inp: React.CSSProperties = {
    width: '100%',
    padding: '6px 10px',
    borderRadius: 6,
    fontSize: 13,
    border: '1px solid var(--color-border)',
    background: 'var(--color-surface)',
    color: 'var(--color-text)',
    boxSizing: 'border-box',
  };
  const tabStyle = (active: boolean): React.CSSProperties => ({
    padding: '7px 16px',
    borderRadius: 6,
    fontSize: 13,
    fontWeight: active ? 600 : 400,
    cursor: 'pointer',
    border: '1px solid',
    borderColor: active ? '#C84000' : 'var(--color-border)',
    background: active ? 'rgba(200,64,0,0.08)' : 'none',
    color: active ? '#C84000' : 'var(--color-text-secondary)',
  });

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(0,0,0,0.6)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 700,
          borderRadius: 12,
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          padding: '28px 28px 24px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Add contacts</h2>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
              fontSize: 18,
            }}
          >
            ×
          </button>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          <button style={tabStyle(tab === 'email')} onClick={() => switchTab('email')}>
            Email addresses
          </button>
          <button style={tabStyle(tab === 'phone')} onClick={() => switchTab('phone')}>
            Phone numbers
          </button>
          <button style={tabStyle(tab === 'csv')} onClick={() => switchTab('csv')}>
            Import CSV
          </button>
        </div>

        {!result && (
          <div style={{ marginBottom: 16 }}>
            <AudiencePicker value={audienceNames} onChange={setAudienceNames} />
          </div>
        )}

        {result ? (
          <ResultSummary result={result} noun={tab === 'csv' ? 'channel' : 'contact'} onClose={onClose} />
        ) : tab === 'email' ? (
          <>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 14px' }}>
              Each email becomes a channel contacts can receive announcements on. Requires an email connection in
              Integrations.
            </p>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 28px', gap: 8, marginBottom: 8 }}>
                {['Email address *', 'Display name', 'Partner / company', ''].map((h, i) => (
                  <span
                    key={i}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: 'var(--color-text-secondary)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    {h}
                  </span>
                ))}
              </div>
              {emailRows.map((row, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.2fr 1fr 1fr 28px',
                    gap: 8,
                    marginBottom: 8,
                    alignItems: 'center',
                  }}
                >
                  <input
                    type="email"
                    placeholder="jane@acme.com"
                    value={row.email}
                    onChange={(e) => updateEmailRow(idx, 'email', e.target.value)}
                    style={inp}
                    autoFocus={idx === emailRows.length - 1 && idx > 0}
                  />
                  <input
                    type="text"
                    placeholder="Jane Doe"
                    value={row.name}
                    onChange={(e) => updateEmailRow(idx, 'name', e.target.value)}
                    style={inp}
                  />
                  <input
                    type="text"
                    placeholder="Acme Corp"
                    value={row.partnerName}
                    onChange={(e) => updateEmailRow(idx, 'partnerName', e.target.value)}
                    style={inp}
                  />
                  <button
                    onClick={() => removeEmailRow(idx)}
                    disabled={emailRows.length === 1}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: emailRows.length === 1 ? 'var(--color-text-disabled)' : '#f87171',
                      cursor: emailRows.length === 1 ? 'default' : 'pointer',
                      fontSize: 18,
                      lineHeight: 1,
                      padding: 0,
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                onClick={addEmailRow}
                style={{
                  marginTop: 4,
                  background: 'none',
                  border: '1px dashed var(--color-border)',
                  borderRadius: 7,
                  padding: '7px 14px',
                  fontSize: 13,
                  color: 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  width: '100%',
                }}
              >
                + Add row
              </button>
            </div>
            {emailErr && <p style={{ fontSize: 13, color: '#f87171', margin: '10px 0 0' }}>{emailErr}</p>}
            <div
              style={{ display: 'flex', gap: 10, justifyContent: 'space-between', marginTop: 20, alignItems: 'center' }}
            >
              <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                {validEmails.length} valid email{validEmails.length !== 1 ? 's' : ''} ready
              </span>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  onClick={onClose}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 7,
                    fontSize: 13,
                    background: 'none',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={submitEmails}
                  disabled={emailBusy || noAudience}
                  style={{
                    padding: '8px 18px',
                    borderRadius: 7,
                    fontSize: 13,
                    fontWeight: 600,
                    background: '#C84000',
                    border: 'none',
                    color: '#fff',
                    cursor: 'pointer',
                    opacity: emailBusy ? 0.6 : 1,
                  }}
                >
                  {emailBusy
                    ? 'Adding…'
                    : `Add ${validEmails.length > 0 ? validEmails.length : ''} contact${validEmails.length !== 1 ? 's' : ''}`}
                </button>
              </div>
            </div>
          </>
        ) : tab === 'phone' ? (
          <>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 14px' }}>
              Each number becomes an SMS channel. Any format accepted — we normalise to E.164. Requires an SMS
              connection (Twilio) in Integrations.
            </p>
            <div style={{ overflowY: 'auto', flex: 1 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 28px', gap: 8, marginBottom: 8 }}>
                {['Phone number *', 'Display name', 'Partner / company', ''].map((h, i) => (
                  <span
                    key={i}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: 'var(--color-text-secondary)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    {h}
                  </span>
                ))}
              </div>
              {phoneRows.map((row, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.2fr 1fr 1fr 28px',
                    gap: 8,
                    marginBottom: 8,
                    alignItems: 'center',
                  }}
                >
                  <input
                    type="tel"
                    placeholder="+1 415 555 0100"
                    value={row.phone}
                    onChange={(e) => updatePhoneRow(idx, 'phone', e.target.value)}
                    style={inp}
                    autoFocus={idx === phoneRows.length - 1 && idx > 0}
                  />
                  <input
                    type="text"
                    placeholder="John Smith"
                    value={row.name}
                    onChange={(e) => updatePhoneRow(idx, 'name', e.target.value)}
                    style={inp}
                  />
                  <input
                    type="text"
                    placeholder="Acme Corp"
                    value={row.partnerName}
                    onChange={(e) => updatePhoneRow(idx, 'partnerName', e.target.value)}
                    style={inp}
                  />
                  <button
                    onClick={() => removePhoneRow(idx)}
                    disabled={phoneRows.length === 1}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: phoneRows.length === 1 ? 'var(--color-text-disabled)' : '#f87171',
                      cursor: phoneRows.length === 1 ? 'default' : 'pointer',
                      fontSize: 18,
                      lineHeight: 1,
                      padding: 0,
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                onClick={addPhoneRow}
                style={{
                  marginTop: 4,
                  background: 'none',
                  border: '1px dashed var(--color-border)',
                  borderRadius: 7,
                  padding: '7px 14px',
                  fontSize: 13,
                  color: 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  width: '100%',
                }}
              >
                + Add row
              </button>
            </div>
            {phoneErr && <p style={{ fontSize: 13, color: '#f87171', margin: '10px 0 0' }}>{phoneErr}</p>}
            <div
              style={{ display: 'flex', gap: 10, justifyContent: 'space-between', marginTop: 20, alignItems: 'center' }}
            >
              <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                {validPhones.length} valid number{validPhones.length !== 1 ? 's' : ''} ready
              </span>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  onClick={onClose}
                  style={{
                    padding: '8px 16px',
                    borderRadius: 7,
                    fontSize: 13,
                    background: 'none',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={submitPhones}
                  disabled={phoneBusy || noAudience}
                  style={{
                    padding: '8px 18px',
                    borderRadius: 7,
                    fontSize: 13,
                    fontWeight: 600,
                    background: '#C84000',
                    border: 'none',
                    color: '#fff',
                    cursor: 'pointer',
                    opacity: phoneBusy ? 0.6 : 1,
                  }}
                >
                  {phoneBusy
                    ? 'Adding…'
                    : `Add ${validPhones.length > 0 ? validPhones.length : ''} number${validPhones.length !== 1 ? 's' : ''}`}
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 14px' }}>
              Upload a spreadsheet exported as CSV. Download a template to see the exact columns needed.
            </p>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              {(['email-channels', 'sms-channels'] as CsvImportType[]).map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    setCsvType(t);
                    setCsvFile(null);
                    setCsvErr('');
                  }}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    border: '1px solid',
                    borderColor: csvType === t ? '#C84000' : 'var(--color-border)',
                    background: csvType === t ? 'rgba(200,64,0,0.08)' : 'none',
                    color: csvType === t ? '#C84000' : 'var(--color-text-secondary)',
                  }}
                >
                  {t === 'email-channels' ? 'Email CSV' : 'Phone / SMS CSV'}
                </button>
              ))}
            </div>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '0 0 6px' }}>
              Required columns:{' '}
              <code style={{ background: 'var(--color-surface-subtle)', padding: '1px 5px', borderRadius: 4 }}>
                {csvType === 'email-channels' ? 'name, email, partner_name' : 'name, phone_number, partner_name'}
              </code>
            </p>
            <a
              href={csvImport.templateUrl(csvType)}
              download
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: '#C84000',
                textDecoration: 'none',
                marginBottom: 16,
              }}
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M8 2v8M5 7l3 3 3-3" />
                <path d="M2 14h12" />
              </svg>
              Download template
            </a>
            <div
              style={{
                border: '2px dashed var(--color-border)',
                borderRadius: 8,
                padding: '28px 16px',
                textAlign: 'center',
                marginBottom: 16,
                cursor: 'pointer',
              }}
              onClick={() => document.getElementById('csv-channel-file')?.click()}
            >
              <input
                id="csv-channel-file"
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setCsvFile(f);
                }}
              />
              {csvFile ? (
                <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>{csvFile.name}</span>
              ) : (
                <>
                  <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Click to choose a CSV file</span>
                </>
              )}
            </div>
            {csvErr && <p style={{ fontSize: 13, color: '#f87171', margin: '0 0 12px' }}>{csvErr}</p>}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                onClick={onClose}
                style={{
                  padding: '8px 16px',
                  borderRadius: 7,
                  fontSize: 13,
                  background: 'none',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text-secondary)',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={submitCsv}
                disabled={csvBusy || !csvFile || noAudience}
                style={{
                  padding: '8px 18px',
                  borderRadius: 7,
                  fontSize: 13,
                  fontWeight: 600,
                  background: '#C84000',
                  border: 'none',
                  color: '#fff',
                  cursor: 'pointer',
                  opacity: csvBusy || !csvFile ? 0.6 : 1,
                }}
              >
                {csvBusy ? 'Importing…' : 'Import'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type Kit = { platform: string; channelName: string; subject: string; body: string; deeplink?: string };

function KitModal({ channelId, onClose }: { channelId: string; onClose: () => void }) {
  const [kit, setKit] = useState<Kit | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`${BASE}/api/channels/${channelId}/onboarding-kit`, { credentials: 'include' })
      .then((r) => r.json() as Promise<Kit>)
      .then(setKit)
      .catch(() => {});
  }, [channelId]);

  function copy() {
    if (!kit) return;
    navigator.clipboard.writeText(`Subject: ${kit.subject}\n\n${kit.body}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.4)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--color-surface)',
          borderRadius: 12,
          padding: 28,
          maxWidth: 520,
          width: '100%',
          maxHeight: '80vh',
          overflow: 'auto',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-text)', margin: 0 }}>
            Partner onboarding kit
          </h2>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--color-text-secondary)',
              fontSize: 18,
            }}
          >
            ✕
          </button>
        </div>
        {!kit ? (
          <p style={{ color: 'var(--color-text-secondary)' }}>Loading…</p>
        ) : (
          <>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 4 }}>Subject</p>
            <p style={{ fontSize: 14, fontWeight: 500, color: 'var(--color-text)', marginBottom: 16 }}>{kit.subject}</p>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 4 }}>Message</p>
            <pre
              style={{
                fontSize: 13,
                color: 'var(--color-text)',
                background: 'var(--color-surface-subtle)',
                borderRadius: 8,
                padding: 14,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                marginBottom: 16,
              }}
            >
              {kit.body}
            </pre>
            {kit.deeplink && (
              <p style={{ fontSize: 13, marginBottom: 16 }}>
                <span style={{ color: 'var(--color-text-secondary)' }}>Deeplink: </span>
                <a href={kit.deeplink} target="_blank" rel="noreferrer" style={{ color: 'var(--color-brand)' }}>
                  {kit.deeplink}
                </a>
              </p>
            )}
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={copy} className="btn btn-secondary" style={{ flex: 1 }}>
                {copied ? '✓ Copied' : 'Copy to clipboard'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const TH: React.CSSProperties = {
  padding: '10px 16px',
  textAlign: 'left',
  fontSize: 11,
  fontWeight: 500,
  color: 'var(--color-text-secondary)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  background: 'var(--color-surface-subtle)',
};

function SkeletonRows() {
  return (
    <>
      {Array.from({ length: 4 }).map((_, i) => (
        <tr key={i} className="table-row">
          <td style={{ padding: '0 16px' }}>
            <div className="skeleton" style={{ width: '50%', height: 13 }} />
          </td>
          <td style={{ padding: '0 16px' }}>
            <div className="skeleton" style={{ width: 60, height: 13 }} />
          </td>
          <td style={{ padding: '0 16px' }}>
            <div className="skeleton" style={{ width: 44, height: 20, borderRadius: 4 }} />
          </td>
        </tr>
      ))}
    </>
  );
}

function SmsBadge({ reg }: { reg: SmsRegistration | null }) {
  if (!reg) return null;
  const { brandStatus, campaignStatus } = reg;
  if (campaignStatus === 'approved') {
    return (
      <Link href="/settings/sms-registration" style={{ textDecoration: 'none' }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            padding: '2px 8px',
            borderRadius: 10,
            background: '#dcfce7',
            color: '#166534',
            whiteSpace: 'nowrap',
          }}
        >
          🟢 Registered
        </span>
      </Link>
    );
  }
  if (brandStatus === 'pending' || campaignStatus === 'pending') {
    return (
      <Link href="/settings/sms-registration" style={{ textDecoration: 'none' }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 600,
            padding: '2px 8px',
            borderRadius: 10,
            background: '#fef3c7',
            color: '#92400e',
            whiteSpace: 'nowrap',
          }}
        >
          🟡 Pending
        </span>
      </Link>
    );
  }
  return (
    <Link href="/settings/sms-registration" style={{ textDecoration: 'none' }}>
      <span
        style={{
          fontSize: 11,
          fontWeight: 600,
          padding: '2px 8px',
          borderRadius: 10,
          background: '#fee2e2',
          color: '#991b1b',
          whiteSpace: 'nowrap',
        }}
      >
        🔴 Action needed
      </span>
    </Link>
  );
}

type ClassificationStat = { channelId: string; platform: string; total: number; correct: number; accuracy: number };

const NO_FILTERS: ChannelFilterValues = { q: '', audienceId: '', platform: '', connectionId: '', status: '' };
const SEARCH_WAIT_MS = 250;

function ScoreBadge({ score }: { score: number | undefined }) {
  if (score === undefined) return <span style={{ color: 'var(--color-text-disabled)', fontSize: 12 }}>—</span>;
  return (
    <span
      title={`Effectiveness score: ${score}/100`}
      style={{
        fontSize: 12,
        fontWeight: 600,
        padding: '2px 8px',
        borderRadius: 10,
        background: score >= 70 ? '#dcfce7' : score >= 40 ? '#fef3c7' : '#fee2e2',
        color: score >= 70 ? '#166534' : score >= 40 ? '#92400e' : '#991b1b',
        whiteSpace: 'nowrap',
      }}
    >
      {score}/100
    </span>
  );
}

function useIsOrgAdmin() {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    auth
      .me()
      .then((r) => setAdmin(r.orgRole === 'org_admin' || r.orgRole === 'org_owner'))
      .catch(() => setAdmin(false));
  }, []);
  return admin;
}

function useChannelList(spaceId: string | null) {
  const [draft, setDraft] = useState('');
  const params = useSearchParams();
  const [filters, setFilters] = useState<ChannelFilterValues>(() => ({
    ...NO_FILTERS,
    platform: params.get('platform') ?? '',
    connectionId: params.get('connectionId') ?? '',
  }));
  useEffect(() => {
    const timer = setTimeout(() => setFilters((old) => ({ ...old, q: draft.trim() })), SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [draft]);
  const list = usePagedList<Channel>(
    async (cursor) => {
      const r = await api.list({ spaceId: spaceId ?? undefined, ...filters, cursor });
      return { items: r.channels, nextCursor: r.nextCursor, total: r.total };
    },
    `${spaceId}|${JSON.stringify(filters)}`,
    Boolean(spaceId),
  );
  const filtered = Object.values(filters).some((v) => v !== '');
  return { list, draft, setDraft, filters, setFilters, filtered };
}

function ChannelsContent() {
  const [kitChannelId, setKitChannelId] = useState<string | null>(null);
  const [showAddContacts, setShowAddContacts] = useState(false);
  const { activeSpaceId: defaultSpaceId, showSpaces, joinedSpaces } = useSpace();
  const canRun = useCanRunActiveSpace();
  const [reloadKey, setReloadKey] = useState(0);
  const [help, setHelp] = useState<{ platform: string; connectionIds: string[] } | null>(null);
  const [repliesBusy, setRepliesBusy] = useState<string | null>(null);
  const [repliesError, setRepliesError] = useState('');
  const [notice, setNotice] = useState('');
  const isOrgAdmin = useIsOrgAdmin();
  const { list, draft, setDraft, filters, setFilters, filtered } = useChannelList(defaultSpaceId);
  const { rows, loading } = list;
  const filterKey = JSON.stringify(filters);
  useEffect(() => setNotice(''), [filterKey]);
  const reload = () => {
    setReloadKey((k) => k + 1);
    void list.refresh();
  };
  async function setReplies(ch: Channel, next: boolean) {
    setRepliesBusy(ch.id);
    setRepliesError('');
    try {
      await api.update(ch.id, { monitor: next });
      if (next)
        setHelp({ platform: ch.platform, connectionIds: ch.platformConnectionId ? [ch.platformConnectionId] : [] });
      reload();
    } catch (e) {
      setRepliesError(e instanceof Error ? e.message : 'Could not change partner replies. Please try again.');
    } finally {
      setRepliesBusy(null);
    }
  }
  const [smsReg, setSmsReg] = useState<SmsRegistration | null>(null);
  const [activeTab, setActiveTab] = useState<'channels' | 'activity'>('channels');
  const [classStats, setClassStats] = useState<ClassificationStat[]>([]);
  const [audienceOptions, setAudienceOptions] = useState<{ id: string; name: string }[]>([]);
  const [platformOptions, setPlatformOptions] = useState<string[]>([]);
  const hasSms = platformOptions.includes('sms');

  useEffect(() => {
    if (!defaultSpaceId) return;
    api
      .healthSummary(defaultSpaceId)
      .then((r) => setPlatformOptions(r.platforms.map((p) => p.platform)))
      .catch(() => {});
    allAudiences()
      .then((all) => setAudienceOptions(all.map((a) => ({ id: a.id, name: a.name }))))
      .catch(() => {});
    smsRegistration
      .get()
      .then(setSmsReg)
      .catch(() => {});
    fetch(`${BASE}/api/analytics/classification`, { credentials: 'include' })
      .then((r) => r.json() as Promise<{ stats: ClassificationStat[] }>)
      .then((d) => setClassStats(d.stats ?? []))
      .catch(() => {});
  }, [defaultSpaceId, reloadKey]);

  return (
    <PageContainer>
      {showSpaces && <UnplacedChannels spaces={joinedSpaces} defaultSpaceId={defaultSpaceId} onMoved={reload} />}
      {kitChannelId && <KitModal channelId={kitChannelId} onClose={() => setKitChannelId(null)} />}
      {showAddContacts && (
        <AddContactsModal spaceId={defaultSpaceId} onClose={() => setShowAddContacts(false)} onDone={reload} />
      )}
      <ActiveSpaceLine label="Channels in" />
      <PageHeader
        title="Channels"
        description="All connected channels in this Space."
        action={
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => setShowAddContacts(true)}
              style={{
                padding: '8px 14px',
                borderRadius: 7,
                fontSize: 13,
                fontWeight: 500,
                background: 'none',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text-secondary)',
                cursor: 'pointer',
              }}
            >
              + Add contacts
            </button>
            <Link href="/settings/integrations" className="btn btn-secondary">
              Connect platform
            </Link>
          </div>
        }
      />
      <WhatIsThis
        line="A test channel only receives test sends, so you can check a message before it reaches partners. Live and test never mix."
        label="What is a test channel?"
      >
        <p style={{ margin: '0 0 8px' }}>
          To make one, open the Live or Test label on a channel below and choose &quot;Make this a test channel&quot;.
        </p>
        <p style={{ margin: '0 0 8px' }}>
          &quot;Send test&quot; in the composer goes only to this Space&apos;s test channels.
        </p>
        <p style={{ margin: 0 }}>A test channel never receives a real send.</p>
      </WhatIsThis>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 0, borderBottom: '1px solid var(--color-border)', marginBottom: 20 }}>
        {(['channels', 'activity'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: '8px 18px',
              background: 'none',
              border: 'none',
              borderBottom: activeTab === tab ? '2px solid #C84000' : '2px solid transparent',
              color: activeTab === tab ? '#C84000' : 'var(--color-text-secondary)',
              fontWeight: activeTab === tab ? 600 : 400,
              fontSize: 13,
              cursor: 'pointer',
              marginBottom: -1,
              textTransform: 'capitalize',
            }}
          >
            {tab === 'activity' ? 'Activity' : 'Channels'}
          </button>
        ))}
      </div>

      {activeTab === 'activity' && (
        <div className="card" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--color-border)' }}>
            <p style={{ margin: 0, fontSize: 13, fontWeight: 600 }}>AI classification accuracy</p>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>
              How accurately the AI is categorising partner responses per channel.
            </p>
          </div>
          {classStats.length === 0 ? (
            <div
              style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 13 }}
            >
              No monitored messages yet. Classification data appears once partners reply.
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                  {['Platform', 'Messages reviewed', 'Correctly classified', 'Accuracy'].map((h) => (
                    <th key={h} style={TH}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {classStats.map((s, i) => (
                  <tr key={i} className="table-row">
                    <td style={{ padding: '0 16px', fontSize: 13, fontWeight: 500 }}>
                      {PLATFORM_LABELS[s.platform] ?? s.platform}
                    </td>
                    <td style={{ padding: '0 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>{s.total}</td>
                    <td style={{ padding: '0 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
                      {s.correct}
                    </td>
                    <td style={{ padding: '0 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div
                          style={{
                            flex: 1,
                            maxWidth: 80,
                            height: 6,
                            borderRadius: 3,
                            background: 'var(--color-border)',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              height: '100%',
                              width: `${s.accuracy}%`,
                              background: s.accuracy >= 80 ? '#16a34a' : s.accuracy >= 60 ? '#d97706' : '#dc2626',
                              borderRadius: 3,
                            }}
                          />
                        </div>
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: s.accuracy >= 80 ? '#16a34a' : s.accuracy >= 60 ? '#d97706' : '#dc2626',
                            minWidth: 36,
                          }}
                        >
                          {s.accuracy}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'channels' && hasSms && smsReg && smsReg.campaignStatus !== 'approved' && (
        <div
          style={{
            background: '#fef3c7',
            border: '1px solid #fcd34d',
            borderRadius: 10,
            padding: '12px 16px',
            marginBottom: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: 13, color: '#92400e' }}>
            ⚠️ SMS channels require <strong>10DLC registration</strong> to deliver messages to US numbers at full
            throughput.
          </span>
          <Link
            href="/settings/sms-registration"
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: '#92400e',
              textDecoration: 'none',
              whiteSpace: 'nowrap',
              marginLeft: 16,
            }}
          >
            Register now →
          </Link>
        </div>
      )}
      {activeTab === 'channels' && help && (
        <PartnerRepliesHelp platform={help.platform} connectionIds={help.connectionIds} onClose={() => setHelp(null)} />
      )}
      {activeTab === 'channels' && defaultSpaceId && (
        <PartnerRepliesBulk
          platforms={platformOptions}
          spaceId={defaultSpaceId}
          onDone={({ platform, monitor, changed, connectionIds }) => {
            if (monitor && changed > 0) setHelp({ platform, connectionIds });
            reload();
          }}
        />
      )}
      {repliesError && (
        <p role="alert" style={{ color: 'var(--color-error)', fontSize: 13, margin: '0 0 12px' }}>
          {repliesError}
        </p>
      )}
      {notice && (
        <p role="status" style={{ color: 'var(--color-text-secondary)', fontSize: 13, margin: '0 0 12px' }}>
          {notice}
        </p>
      )}
      {activeTab === 'channels' && filters.connectionId && (
        <p style={{ fontSize: 13, margin: '0 0 8px', color: 'var(--color-text-secondary)' }}>
          Showing this connection's channels in this Space.{' '}
          <button
            type="button"
            onClick={() => setFilters((old) => ({ ...old, platform: '', connectionId: '' }))}
            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--color-accent)' }}
          >
            Show all
          </button>
        </p>
      )}
      {activeTab === 'channels' && (
        <ChannelFilters
          draft={draft}
          values={filters}
          audiences={audienceOptions}
          platforms={platformOptions}
          onDraft={setDraft}
          onChange={(patch) => setFilters((old) => ({ ...old, ...patch }))}
        />
      )}
      {activeTab === 'channels' && (
        <div className="card" style={{ overflow: 'hidden' }}>
          {!loading && !list.failed && rows.length === 0 && filtered ? (
            <EmptyState icon={null} message="No channels match. Clear the search or the filters." />
          ) : !loading && !list.failed && rows.length === 0 ? (
            <EmptyState
              icon={
                <svg
                  width="32"
                  height="32"
                  viewBox="0 0 32 32"
                  fill="none"
                  stroke="var(--color-text-disabled)"
                  strokeWidth="1.5"
                >
                  <circle cx="6" cy="16" r="3" />
                  <circle cx="26" cy="8" r="3" />
                  <circle cx="26" cy="24" r="3" />
                  <path d="M9 16L23 9M9 16L23 23" strokeLinecap="round" />
                </svg>
              }
              message="No channels connected yet."
              action={
                <Link href="/settings/integrations" className="btn btn-primary">
                  Add your first channel
                </Link>
              }
            />
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                  {[
                    'Channel',
                    'Platform',
                    'Audiences',
                    'Live or test',
                    'Status',
                    'Score',
                    'See partner replies',
                    '',
                  ].map((h) => (
                    <th key={h} style={TH}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <SkeletonRows />
                ) : (
                  rows.map((ch) => (
                    <tr key={ch.id} className="table-row">
                      <td style={{ padding: '0 16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              background: PLATFORM_COLORS[ch.platform] ?? '#94A3B8',
                              flexShrink: 0,
                            }}
                          />
                          <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>{ch.name}</span>
                        </div>
                      </td>
                      <td style={{ padding: '0 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
                        <PlatformWithWorkspace platform={ch.platform} workspaceName={ch.workspaceName} />
                      </td>
                      <td style={{ padding: '4px 16px' }}>
                        <ChannelAudiences
                          channelId={ch.id}
                          env={ch.env}
                          audiences={ch.audiences ?? []}
                          onChanged={reload}
                        />
                      </td>
                      <td style={{ padding: '0 16px' }}>
                        <ChannelEnvControl
                          channelId={ch.id}
                          env={ch.env}
                          canChange={canRun}
                          hasAudience={(ch.audiences ?? []).length > 0}
                          onChanged={reload}
                        />
                      </td>
                      <td style={{ padding: '0 16px' }}>
                        <ChannelStatus healthStatus={ch.healthStatus} disconnectedAt={ch.disconnectedAt} />
                        {ch.isShared && <SharedTag />}
                      </td>
                      <td style={{ padding: '0 16px' }}>
                        <ScoreBadge score={ch.score} />
                      </td>
                      <td style={{ padding: '0 16px' }}>
                        <PartnerRepliesSwitch
                          on={Boolean(ch.monitor)}
                          disabled={Boolean(ch.sendOnly)}
                          busy={repliesBusy === ch.id}
                          onChange={(next) => void setReplies(ch, next)}
                        />
                      </td>
                      <td style={{ padding: '0 16px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
                          {ch.platform === 'sms' && <SmsBadge reg={smsReg} />}
                          {isOrgAdmin && canRemoveChannel(ch) && (
                            <RemoveControl
                              channel={ch}
                              onRemove={async (id) => {
                                const message = await removeChannelOf({ ...ch, id });
                                setNotice(message);
                                reload();
                                return message;
                              }}
                            />
                          )}
                          <button
                            onClick={() => setKitChannelId(ch.id)}
                            className="btn btn-ghost"
                            style={{ fontSize: 12, padding: '4px 10px' }}
                          >
                            Partner kit
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
          <ShowMore
            shown={rows.length}
            total={list.total}
            hasMore={list.hasMore}
            loading={list.loadingMore}
            failed={list.failed}
            noun="channels"
            onMore={() => void list.loadMore()}
            onRetry={() => void list.retry()}
          />
        </div>
      )}
    </PageContainer>
  );
}

export default function ChannelsPage() {
  return (
    <Suspense fallback={null}>
      <ChannelsContent />
    </Suspense>
  );
}
