'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { announcements, announcementVersions, spaces as spacesApi, auth, team, type Space, type Variant } from '../../../../lib/api';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../../../../lib/platform';
import { PresenceAvatars } from '../../../../components/PresenceAvatars';
import { ComposerToolbar } from '../../../../components/ComposerToolbar';
import { CostConfirmModal } from '../../../../components/CostConfirmModal';

type Stage = 'compose' | 'preview' | 'confirm';

export default function NewAnnouncementPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [stage, setStage] = useState<Stage>('compose');
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('');
  const [spaceId, setSpaceId] = useState('');
  const [spaceList, setSpaceList] = useState<Space[]>([]);
  const [announcementId, setAnnouncementId] = useState('');
  const [variants, setVariants] = useState<Variant[]>([]);
  const [activeVariant, setActiveVariant] = useState<string>('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [testSent, setTestSent] = useState(false);
  const [requestAck, setRequestAck] = useState(false);
  const [ackDeadline, setAckDeadline] = useState('');
  const [sendAt, setSendAt] = useState('');
  const [trackLinks, setTrackLinks] = useState(false);
  const [emailSubject, setEmailSubject] = useState('');
  const [volumeWarning, setVolumeWarning] = useState<{ currentDayCount: number; dailyAverage: number } | null>(null);
  const [currentUserId, setCurrentUserId] = useState('');
  const [showCostModal, setShowCostModal] = useState(false);
  const [pastedHadFormatting, setPastedHadFormatting] = useState(false);
  const [attachments, setAttachments] = useState<Array<{ name: string; size: number; type: string; url: string }>>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rawPastedText, setRawPastedText] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState<{ hoursAgo: number } | null>(null);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedSourceRef = useRef('');
  const [isOrgAdmin, setIsOrgAdmin] = useState(false);
  const [distributeToAllSpaces, setDistributeToAllSpaces] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<Array<{ type: string; field: string; message: string }>>([]);
  const [aiSuggestionsLoading, setAiSuggestionsLoading] = useState(false);
  const [aiSuggestionsDismissed, setAiSuggestionsDismissed] = useState(false);
  const [smartSchedule, setSmartSchedule] = useState<{ recommendedLabel: string; confidence: string; note: string } | null>(null);

  useEffect(() => {
    auth.session().then(s => {
      if (s.user?.id) {
        setCurrentUserId(s.user.id);
        team.members().then(r => {
          const me = r.members.find(m => m.id === s.user!.id);
          if (me?.orgRole === 'org_owner' || me?.orgRole === 'org_admin') {
            setIsOrgAdmin(true);
          }
        }).catch(() => {});
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    // Pre-fill from template or nudge URL params
    const templateSource = searchParams.get('templateSource');
    const templateName = searchParams.get('templateName');
    if (templateSource) setSource(decodeURIComponent(templateSource));
    if (templateName) setTitle(decodeURIComponent(templateName));
    if (searchParams.get('enableAck') === 'true') setRequestAck(true);

    spacesApi.list()
      .then(r => {
        setSpaceList(r.spaces);
        if (r.spaces.length > 0 && r.spaces[0]) {
          setSpaceId(r.spaces[0].id);
        }
      })
      .catch(() => {});
  }, [searchParams]);

  // Auto-save every 2 minutes once an announcement ID exists and source has changed
  useEffect(() => {
    if (!announcementId || stage !== 'compose') return;
    const interval = setInterval(async () => {
      if (source === lastSavedSourceRef.current || !source.trim()) return;
      setAutoSaveStatus('saving');
      try {
        await announcementVersions.save(announcementId, 'auto');
        lastSavedSourceRef.current = source;
        setAutoSaveStatus('saved');
      } catch {
        setAutoSaveStatus('idle');
      }
    }, 2 * 60 * 1000);
    autoSaveTimerRef.current = interval as unknown as ReturnType<typeof setTimeout>;
    return () => clearInterval(interval);
  }, [announcementId, source, stage]);

  async function handleFormat() {
    if (!title.trim() || !source.trim() || !spaceId) return;
    setLoading(true);
    setError('');
    try {
      const { announcement } = await announcements.create({
        spaceId, title, source,
        ...(attachments.length > 0 && { attachmentUrls: attachments.map(a => a.url) }),
      });
      setAnnouncementId(announcement.id);
      await announcements.format(announcement.id);
      const { variants: v } = await announcements.variants(announcement.id);
      setVariants(v);
      if (v.length > 0 && v[0]) setActiveVariant(v[0].platform);
      setStage('preview');
      // Fetch AI composition review + smart schedule in background
      setAiSuggestionsLoading(true);
      const base = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';
      Promise.all([
        fetch(`${base}/api/ai/announcements/${announcement.id}/review`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' } })
          .then(r => r.json() as Promise<{ suggestions?: Array<{ type: string; field: string; message: string }> }>)
          .then(d => { setAiSuggestions(d.suggestions ?? []); })
          .catch(() => { /* non-blocking */ }),
        fetch(`${base}/api/ai/announcements/${announcement.id}/smart-schedule`, { credentials: 'include' })
          .then(r => r.json() as Promise<{ recommendedLabel?: string; confidence?: string; note?: string }>)
          .then(d => { if (d.recommendedLabel) setSmartSchedule({ recommendedLabel: d.recommendedLabel, confidence: d.confidence ?? 'low', note: d.note ?? '' }); })
          .catch(() => { /* non-blocking */ }),
      ]).finally(() => setAiSuggestionsLoading(false));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Formatting failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleTestSend() {
    setLoading(true);
    setError('');
    try {
      await announcements.test(announcementId);
      setTestSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test send failed');
    } finally {
      setLoading(false);
    }
  }

  const whatsappChannelCount = variants.filter(v => v.platform === 'whatsapp').length;
  const smsChannelCount = variants.filter(v => v.platform === 'sms').length;
  const hasPaidChannels = whatsappChannelCount > 0 || smsChannelCount > 0;

  async function handleSendClick() {
    const isDupe = await checkDuplicate();
    if (isDupe) return;
    if (hasPaidChannels && sendAt === '') {
      setShowCostModal(true);
      return;
    }
    void handleSend();
  }

  async function checkDuplicate(): Promise<boolean> {
    try {
      const recent = await announcements.list();
      const cutoff = Date.now() - 2 * 60 * 60 * 1000;
      for (const ann of recent.announcements ?? []) {
        if (ann.status === 'sent' && ann.source && new Date(ann.sendAt ?? ann.createdAt).getTime() > cutoff) {
          const similarity = ann.source.length > 0
            ? 1 - levenshtein(source.trim(), ann.source.trim()) / Math.max(source.length, ann.source.length)
            : 0;
          if (similarity > 0.8) {
            const hoursAgo = Math.round((Date.now() - new Date(ann.sendAt ?? ann.createdAt).getTime()) / 3600_000);
            setDuplicateWarning({ hoursAgo });
            return true;
          }
        }
      }
    } catch { /* non-critical, proceed */ }
    return false;
  }

  function levenshtein(a: string, b: string): number {
    const m = a.length, n = b.length;
    const dp: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 0; j <= n; j++) if (dp[0]) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        if (dp[i] && dp[i-1]) {
          dp[i]![j] = a[i-1] === b[j-1]
            ? dp[i-1]![j-1]!
            : 1 + Math.min(dp[i-1]![j]!, dp[i]![j-1]!, dp[i-1]![j-1]!);
        }
      }
    }
    return dp[m]?.[n] ?? 0;
  }

  async function handleDistribute() {
    setLoading(true);
    setError('');
    try {
      await spacesApi.crossSpaceSend({ announcementId });
      router.push('/announcements?distributed=1');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Distribution failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleSend(force = false) {
    setLoading(true);
    setError('');
    setVolumeWarning(null);
    try {
      // Persist options before submitting
      const updateFields: Record<string, unknown> = {};
      if (trackLinks) updateFields['trackLinks'] = true;
      if (emailSubject.trim()) updateFields['emailSubject'] = emailSubject.trim();
      if (requestAck) {
        updateFields['requestAck'] = true;
        if (ackDeadline) updateFields['ackDeadlineAt'] = new Date(ackDeadline).toISOString();
      }
      if (Object.keys(updateFields).length > 0) {
        await announcements.update(announcementId, updateFields as Parameters<typeof announcements.update>[1]);
      }
      // Convert datetime-local (local time) to UTC ISO string for the API.
      const opts: Record<string, unknown> = sendAt !== '' ? { sendAt: new Date(sendAt).toISOString() } : {};
      if (force) opts['force'] = true;
      await announcements.submit(announcementId, opts as Parameters<typeof announcements.submit>[1]);

      if (!requestAck) {
        try {
          const prev = parseInt(localStorage.getItem('co_ack_nudge') ?? '0', 10) || 0;
          localStorage.setItem('co_ack_nudge', String(prev + 1));
        } catch { /* ignore */ }
      }
      router.push('/announcements');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      // Parse volume anomaly 409 response
      try {
        const parsed = JSON.parse(msg);
        if (parsed?.volumeAnomaly) {
          setVolumeWarning({ currentDayCount: parsed.currentDayCount, dailyAverage: parsed.dailyAverage });
          return;
        }
      } catch { /* not JSON */ }
      setError(msg || 'Send failed');
    } finally {
      setLoading(false);
    }
  }

  const activeText = variants.find(v => v.platform === activeVariant)?.payload.text ?? '';

  const PREVIEW_CHAR_LIMITS: Record<string, number> = {
    telegram: 4096, slack: 3000, discord: 2000, whatsapp: 1024, sms: 160,
  };
  const previewLimit = PREVIEW_CHAR_LIMITS[activeVariant] ?? null;
  const previewLen = activeText.length;
  const previewOver = previewLimit !== null && previewLen > previewLimit;
  const previewNear = previewLimit !== null && previewLen > previewLimit * 0.8 && !previewOver;

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '7px 11px',
    border: '1px solid var(--color-border)',
    borderRadius: 4,
    fontSize: 13,
    background: '#fff',
    color: 'var(--color-text)',
    outline: 'none',
    fontFamily: 'inherit',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: 13,
    fontWeight: 500,
    marginBottom: 5,
    color: 'var(--color-text)',
  };

  return (
    <div style={{ padding: '32px', maxWidth: '720px' }}>
      {/* Page header + stepper */}
      <div style={{ marginBottom: '32px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <h1 style={{ margin: 0 }}>New announcement</h1>
          {announcementId && currentUserId && (
            <PresenceAvatars announcementId={announcementId} currentUserId={currentUserId} />
          )}
        </div>

        {/* Visual stepper */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 0 }}>
          {(['compose', 'preview', 'confirm'] as Stage[]).map((s, i) => {
            const stageIndex = ['compose', 'preview', 'confirm'].indexOf(stage);
            const isDone = i < stageIndex;
            const isActive = i === stageIndex;
            return (
              <div key={s} style={{ display: 'flex', alignItems: 'center', flex: i < 2 ? 1 : 'none' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{
                    width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 11, fontWeight: 700,
                    background: isDone ? '#059669' : isActive ? 'var(--color-brand)' : 'transparent',
                    border: `2px solid ${isDone ? '#059669' : isActive ? 'var(--color-brand)' : 'var(--color-border)'}`,
                    color: isDone || isActive ? '#fff' : 'var(--color-text-disabled)',
                    transition: 'all 200ms',
                  }}>
                    {isDone ? (
                      <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M1.5 5l2.5 2.5 5-5" />
                      </svg>
                    ) : i + 1}
                  </div>
                  <span style={{
                    fontSize: 13, fontWeight: isActive ? 600 : 400,
                    color: isDone ? 'var(--color-text-secondary)' : isActive ? 'var(--color-text)' : 'var(--color-text-disabled)',
                    whiteSpace: 'nowrap',
                  }}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </span>
                </div>
                {i < 2 && (
                  <div style={{
                    flex: 1, height: 2, margin: '0 12px',
                    background: isDone ? '#059669' : 'var(--color-border)',
                    borderRadius: 2,
                    transition: 'background 200ms',
                  }} />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {stage === 'compose' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {spaceList.length > 1 && (
            <div>
              <label style={labelStyle}>Space</label>
              <select
                value={spaceId}
                onChange={e => setSpaceId(e.target.value)}
                style={inputStyle}
              >
                {spaceList.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label style={labelStyle}>Title</label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              style={inputStyle}
              placeholder="Quarterly infrastructure update"
            />
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <label style={{ ...labelStyle, marginBottom: 0 }}>
                Message{' '}
                <span style={{ fontWeight: 400, color: 'var(--color-text-secondary)' }}>(Markdown)</span>
              </label>
              {autoSaveStatus === 'saving' && <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Saving…</span>}
              {autoSaveStatus === 'saved' && <span style={{ fontSize: 11, color: '#4ADE80' }}>✓ Draft saved</span>}
            </div>
            <textarea
              rows={12}
              value={source}
              onChange={e => setSource(e.target.value)}
              onPaste={e => {
                const html = e.clipboardData.getData('text/html');
                const text = e.clipboardData.getData('text/plain');
                if (html && html !== text && text.length >= 100) {
                  setRawPastedText(text);
                  setPastedHadFormatting(true);
                } else {
                  setPastedHadFormatting(false);
                }
              }}
              style={{ ...inputStyle, fontFamily: 'var(--font-mono, monospace)', resize: 'none' }}
              placeholder="Write your message in Markdown. ChannelOps will format it natively for each platform."
            />
            <ComposerToolbar
              text={source}
              pastedHadFormatting={pastedHadFormatting}
              rawPastedText={rawPastedText}
              onCleanPaste={cleaned => { setSource(cleaned); setPastedHadFormatting(false); }}
            />
          </div>

          {/* Attachments */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <span style={{ ...labelStyle, marginBottom: 0 }}>Attachments</span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingFiles || attachments.length >= 5}
                style={{
                  display: 'flex', alignItems: 'center', gap: 5,
                  padding: '4px 10px', fontSize: 12, fontWeight: 500,
                  border: '1px solid var(--color-border)', borderRadius: 4,
                  background: 'transparent', cursor: 'pointer',
                  color: 'var(--color-text-secondary)',
                  opacity: (uploadingFiles || attachments.length >= 5) ? 0.5 : 1,
                }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
                </svg>
                {uploadingFiles ? 'Uploading…' : '📎 Attach'}
              </button>
              {attachments.length >= 5 && (
                <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Max 5 files</span>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.pdf,.docx,.xlsx,.txt"
              style={{ display: 'none' }}
              onChange={async e => {
                const files = Array.from(e.target.files ?? []);
                if (!files.length) return;
                setUploadingFiles(true);
                setUploadError('');
                const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
                for (const file of files) {
                  if (attachments.length >= 5) break;
                  if (file.size > 25 * 1024 * 1024) {
                    setUploadError(`${file.name} exceeds 25 MB limit`);
                    continue;
                  }
                  const form = new FormData();
                  form.append('file', file);
                  try {
                    const res = await fetch(`${BASE}/api/attachments/upload`, {
                      method: 'POST',
                      credentials: 'include',
                      body: form,
                    });
                    if (!res.ok) {
                      const data = await res.json().catch(() => ({ error: 'Upload failed' })) as { error?: string };
                      setUploadError(data.error ?? `Failed to upload ${file.name}`);
                      continue;
                    }
                    const data = await res.json() as { url: string; name: string; size: number; type: string };
                    setAttachments(prev => [...prev, { url: data.url, name: data.name, size: data.size, type: data.type }]);
                  } catch {
                    setUploadError(`Failed to upload ${file.name} — check your connection`);
                  }
                }
                setUploadingFiles(false);
                if (e.target) e.target.value = '';
              }}
            />
            {uploadError && (
              <div style={{ fontSize: 12, color: 'var(--color-error)', marginBottom: 6 }}>{uploadError}</div>
            )}
            {attachments.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {attachments.map((a, i) => (
                  <div key={i} style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 4,
                    fontSize: 12, background: 'var(--color-surface-subtle)',
                  }}>
                    <span style={{ color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, marginRight: 8 }}>
                      {a.type.startsWith('image/') ? '🖼' : '📄'} {a.name}
                      <span style={{ color: 'var(--color-text-muted)', marginLeft: 6 }}>
                        {a.size < 1024 * 1024 ? `${(a.size / 1024).toFixed(0)} KB` : `${(a.size / 1024 / 1024).toFixed(1)} MB`}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttachments(prev => prev.filter((_, j) => j !== i))}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)', fontSize: 14, padding: '0 4px', flexShrink: 0 }}
                    >×</button>
                  </div>
                ))}
              </div>
            )}
            {attachments.length === 0 && !uploadingFiles && (
              <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                PNG, JPG, GIF, PDF, DOCX, XLSX · Max 25 MB · Up to 5 files
              </div>
            )}
          </div>

          {error && (
            <div style={{ padding: '10px 12px', background: 'var(--color-error-light)', border: '1px solid #FECACA', borderRadius: 4, fontSize: 13, color: 'var(--color-error)' }}>
              {error}
            </div>
          )}

          <button
            onClick={handleFormat}
            disabled={loading || !title.trim() || !source.trim() || !spaceId}
            className="btn btn-primary"
            style={{ justifyContent: 'center', padding: '10px 20px', alignSelf: 'flex-start' }}
          >
            {loading ? 'Formatting…' : 'Format for all channels →'}
          </button>
        </div>
      )}

      {stage === 'preview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* AI composition review panel */}
          {!aiSuggestionsDismissed && (aiSuggestionsLoading || aiSuggestions.length > 0 || smartSchedule) && (
            <div style={{ background: '#F0F9FF', border: '1px solid #BAE6FD', borderRadius: 8, padding: '12px 16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#0369A1' }}>✦ AI Review</span>
                <button onClick={() => setAiSuggestionsDismissed(true)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B', fontSize: 18, lineHeight: 1, padding: 0 }}>×</button>
              </div>
              {aiSuggestionsLoading && (
                <p style={{ fontSize: 13, color: '#64748B', margin: 0 }}>Reviewing…</p>
              )}
              {!aiSuggestionsLoading && aiSuggestions.length === 0 && !smartSchedule && (
                <p style={{ fontSize: 13, color: '#15803D', margin: 0 }}>✓ Looks good — no suggestions.</p>
              )}
              {aiSuggestions.map((s, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 4, background: s.type === 'warning' ? '#FEF3C7' : '#EFF6FF', color: s.type === 'warning' ? '#92400E' : '#1D4ED8', flexShrink: 0 }}>
                    {s.type === 'warning' ? '⚠' : 'ℹ'} {s.field}
                  </span>
                  <span style={{ fontSize: 13, color: '#0F172A' }}>{s.message}</span>
                </div>
              ))}
              {smartSchedule && (
                <div style={{ marginTop: aiSuggestions.length > 0 ? 8 : 0, paddingTop: aiSuggestions.length > 0 ? 8 : 0, borderTop: aiSuggestions.length > 0 ? '1px solid #BAE6FD' : 'none', fontSize: 13, color: '#0369A1' }}>
                  <strong>Best send time:</strong> {smartSchedule.recommendedLabel}
                  <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 600, padding: '1px 5px', borderRadius: 3, background: '#E0F2FE', color: '#0369A1', textTransform: 'uppercase' }}>{smartSchedule.confidence} confidence</span>
                  <p style={{ margin: '4px 0 0', color: '#64748B', fontSize: 12 }}>{smartSchedule.note}</p>
                </div>
              )}
            </div>
          )}

          {/* Platform tabs */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {variants.map(v => (
              <button
                key={v.platform}
                onClick={() => setActiveVariant(v.platform)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '5px 12px',
                  borderRadius: 4,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                  background: activeVariant === v.platform ? 'var(--color-brand-light)' : 'transparent',
                  border: `1px solid ${activeVariant === v.platform ? 'var(--color-brand-border)' : 'var(--color-border)'}`,
                  color: activeVariant === v.platform ? 'var(--color-brand)' : 'var(--color-text-secondary)',
                  transition: 'all 100ms',
                }}
              >
                <span
                  style={{ width: 7, height: 7, borderRadius: '50%', background: PLATFORM_COLORS[v.platform] ?? '#6B7280', flexShrink: 0 }}
                />
                {PLATFORM_LABELS[v.platform] ?? v.platform}
              </button>
            ))}
          </div>

          {/* Formatted text preview */}
          <div className="card" style={{ padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <p style={{ fontSize: 11, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--color-text-secondary)', margin: 0 }}>
                {PLATFORM_LABELS[activeVariant] ?? activeVariant} preview
              </p>
              {previewLimit !== null && (
                <span style={{
                  fontSize: 11, padding: '2px 8px', borderRadius: 4, whiteSpace: 'nowrap',
                  color: previewOver ? '#DC2626' : previewNear ? '#D97706' : 'var(--color-text-disabled)',
                  background: previewOver ? 'rgba(220,38,38,0.08)' : previewNear ? 'rgba(217,119,6,0.08)' : 'transparent',
                  border: `1px solid ${previewOver ? 'rgba(220,38,38,0.2)' : previewNear ? 'rgba(217,119,6,0.2)' : 'var(--color-border)'}`,
                }}>
                  {previewLen.toLocaleString()} / {previewLimit.toLocaleString()}
                  {previewOver && ' ✗ truncated'}
                  {previewNear && ' ⚠'}
                  {activeVariant === 'sms' && previewLen > 0 && ` · ${Math.ceil(previewLen / 153)} part${Math.ceil(previewLen / 153) !== 1 ? 's' : ''}`}
                </span>
              )}
            </div>
            <pre style={{ fontSize: 13, color: 'var(--color-text)', fontFamily: 'var(--font-mono, monospace)', whiteSpace: 'pre-wrap', lineHeight: 1.6, margin: 0 }}>
              {activeText}
            </pre>
          </div>

          {testSent && (
            <div style={{ padding: '10px 12px', background: 'var(--color-success-light)', border: '1px solid #A7F3D0', borderRadius: 4, fontSize: 13, color: 'var(--color-success)' }}>
              Test sent to your test channels.
            </div>
          )}

          {error && (
            <div style={{ padding: '10px 12px', background: 'var(--color-error-light)', border: '1px solid #FECACA', borderRadius: 4, fontSize: 13, color: 'var(--color-error)' }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={handleTestSend}
              disabled={loading}
              className="btn btn-secondary"
            >
              {loading ? 'Sending…' : testSent ? 'Send test again' : 'Send test'}
            </button>
            <button
              onClick={() => setStage('confirm')}
              disabled={loading}
              className="btn btn-primary"
            >
              Review & send →
            </button>
          </div>
        </div>
      )}

      {stage === 'confirm' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card" style={{ padding: 20 }}>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 4 }}>Title</p>
            <p style={{ fontSize: 14, fontWeight: 600, marginBottom: 16 }}>{title}</p>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 8 }}>Platforms</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {variants.map(v => (
                <span
                  key={v.platform}
                  className="badge"
                  style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)', color: 'var(--color-text)' }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: PLATFORM_COLORS[v.platform] ?? '#6B7280' }} />
                  {PLATFORM_LABELS[v.platform] ?? v.platform}
                </span>
              ))}
            </div>
          </div>

          {/* Schedule option */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14 }}>
              <input
                type="checkbox"
                checked={sendAt !== ''}
                onChange={e => setSendAt(e.target.checked ? new Date(Date.now() + 3600_000).toISOString().slice(0, 16) : '')}
                style={{ width: 16, height: 16, cursor: 'pointer' }}
              />
              <span>Schedule for later</span>
            </label>
            {sendAt === '' && (
              <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginLeft: 26 }}>
                Leave unchecked to send immediately.
              </p>
            )}
            {sendAt !== '' && (
              <input
                type="datetime-local"
                value={sendAt}
                onChange={e => setSendAt(e.target.value)}
                style={{ ...inputStyle, marginLeft: 26, width: 'auto' }}
              />
            )}
          </div>

          {/* Ack nudge — shown when tracking is off */}
          {!requestAck && (() => {
            let nudgeCount = 0;
            try { nudgeCount = parseInt(localStorage.getItem('co_ack_nudge') ?? '0', 10) || 0; } catch { /* ignore */ }
            if (nudgeCount >= 5) return null;
            return (
              <div style={{
                fontSize: 12, color: '#1D4ED8', background: '#EFF6FF',
                border: '1px solid #BFDBFE', borderRadius: 7, padding: '8px 12px',
                display: 'flex', alignItems: 'center', gap: 8,
              }}>
                <span>ℹ</span>
                <span style={{ flex: 1 }}>Enable confirmation tracking to know if partners acted on this.</span>
                <button
                  onClick={() => setRequestAck(true)}
                  style={{ fontSize: 11, fontWeight: 600, color: '#1D4ED8', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline', whiteSpace: 'nowrap' }}
                >
                  Enable
                </button>
              </div>
            );
          })()}

          {/* Request acknowledgment */}
          <div
            style={{
              padding: 16,
              borderRadius: 8,
              border: requestAck ? '1px solid rgba(59,130,246,0.4)' : '1px solid var(--color-border)',
              background: requestAck ? 'rgba(59,130,246,0.06)' : 'transparent',
              transition: 'all 150ms',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={requestAck}
                onChange={e => setRequestAck(e.target.checked)}
                style={{ width: 16, height: 16, cursor: 'pointer', marginTop: 2 }}
              />
              <div>
                <p style={{ fontSize: 14, fontWeight: 500, margin: '0 0 2px' }}>Request confirmation</p>
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0 }}>
                  Recipients confirm they have read or acted on this message. Reminders send automatically until everyone responds.
                </p>
              </div>
            </label>
            {requestAck && (
              <div style={{ marginTop: 12, marginLeft: 26 }}>
                <label style={{ fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 4 }}>
                  Deadline (optional)
                </label>
                <input
                  type="datetime-local"
                  value={ackDeadline}
                  onChange={e => setAckDeadline(e.target.value)}
                  style={{ ...inputStyle, width: 'auto' }}
                />
                <p style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 6 }}>
                  ChannelOps will follow up every 24 h until all targets confirm or this deadline passes.
                </p>
              </div>
            )}
          </div>

          {/* Link tracking */}
          <div
            style={{
              padding: 16,
              borderRadius: 8,
              border: trackLinks ? '1px solid rgba(59,130,246,0.4)' : '1px solid var(--color-border)',
              background: trackLinks ? 'rgba(59,130,246,0.06)' : 'transparent',
              transition: 'all 150ms',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={trackLinks}
                onChange={e => setTrackLinks(e.target.checked)}
                style={{ width: 16, height: 16, cursor: 'pointer', marginTop: 2 }}
              />
              <div>
                <p style={{ fontSize: 14, fontWeight: 500, margin: '0 0 2px' }}>Track link clicks</p>
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0 }}>
                  Links in your message will be replaced with tracked short links. See who clicked what.
                </p>
              </div>
            </label>
          </div>

          {isOrgAdmin && spaceList.length > 1 && (
            <div
              style={{
                padding: 16,
                borderRadius: 8,
                border: distributeToAllSpaces ? '1px solid rgba(200,64,0,0.4)' : '1px solid var(--color-border)',
                background: distributeToAllSpaces ? 'rgba(200,64,0,0.05)' : 'transparent',
                transition: 'all 150ms',
              }}
            >
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={distributeToAllSpaces}
                  onChange={e => setDistributeToAllSpaces(e.target.checked)}
                  style={{ width: 16, height: 16, cursor: 'pointer', marginTop: 2 }}
                />
                <div>
                  <p style={{ fontSize: 14, fontWeight: 500, margin: '0 0 2px' }}>Distribute to all Spaces</p>
                  <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0 }}>
                    Copies this announcement as a draft into every active Space. Operators in each Space can review and send.
                  </p>
                </div>
              </label>
            </div>
          )}

          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
            {distributeToAllSpaces
              ? `This will create drafts in all ${spaceList.length} active Spaces. You cannot undo a send.`
              : 'This will send to all live channels in the space. You cannot undo a send.'}
          </p>

          {error && (
            <div style={{ padding: '10px 12px', background: 'var(--color-error-light)', border: '1px solid #FECACA', borderRadius: 4, fontSize: 13, color: 'var(--color-error)' }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={() => setStage('preview')}
              className="btn btn-secondary"
            >
              ← Back
            </button>
            {distributeToAllSpaces ? (
              <button
                onClick={() => void handleDistribute()}
                disabled={loading}
                className="btn btn-primary"
              >
                {loading ? 'Distributing…' : `Distribute to all Spaces`}
              </button>
            ) : (
              <button
                onClick={handleSendClick}
                disabled={loading}
                className="btn btn-primary"
              >
                {loading ? 'Sending…' : 'Send now'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Cost transparency modal — shown when WhatsApp/SMS channels are targeted */}
      {showCostModal && (
        <CostConfirmModal
          whatsappCount={whatsappChannelCount}
          smsCount={smsChannelCount}
          onConfirm={() => { setShowCostModal(false); void handleSend(); }}
          onCancel={() => setShowCostModal(false)}
        />
      )}

      {/* Duplicate send warning */}
      {duplicateWarning && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 8999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.5)' }}>
          <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12, padding: '28px 32px', maxWidth: 440, width: '90%' }}>
            <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-text)', marginBottom: 8 }}>
              ⚠ This looks like a duplicate
            </h3>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 20, lineHeight: 1.5 }}>
              You sent a very similar message {duplicateWarning.hoursAgo === 0 ? 'just now' : `${duplicateWarning.hoursAgo} hour${duplicateWarning.hoursAgo !== 1 ? 's' : ''} ago`}.
              Sending again will post a second copy to all matching channels.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setDuplicateWarning(null)}
                style={{ padding: '8px 20px', borderRadius: 7, border: '1px solid var(--color-border)', background: 'none', color: 'var(--color-text)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
              >
                Cancel
              </button>
              <button
                onClick={() => { setDuplicateWarning(null); void handleSend(); }}
                style={{ padding: '8px 20px', borderRadius: 7, border: 'none', background: 'var(--color-brand)', color: '#fff', cursor: 'pointer', fontSize: 13 }}
              >
                Yes, send again
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Volume anomaly confirmation modal */}
      {volumeWarning && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.6)' }}>
          <div style={{ background: '#1A1D24', border: '1px solid rgba(248,113,113,0.3)', borderRadius: 12, padding: 24, maxWidth: 440, width: '90%' }}>
            <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8, color: '#F87171' }}>Unusually high send volume</h3>
            <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.65)', marginBottom: 16, lineHeight: 1.6 }}>
              Your account has sent to <strong style={{ color: '#fff' }}>{volumeWarning.currentDayCount}</strong> channels today, compared to a daily average of <strong style={{ color: '#fff' }}>{volumeWarning.dailyAverage}</strong>. This is more than 3× your usual volume.
            </p>
            <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginBottom: 20 }}>
              If this is intentional (e.g. a new partner cohort was added), you can proceed. Otherwise, review your channel list before sending.
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setVolumeWarning(null)}
                style={{ padding: '8px 16px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.12)', background: 'none', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', fontSize: 13 }}
              >
                Cancel
              </button>
              <button
                onClick={() => { setVolumeWarning(null); handleSend(true); }}
                style={{ padding: '8px 16px', borderRadius: 6, border: 'none', background: '#C84000', color: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
              >
                Send anyway
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
