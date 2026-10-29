'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { announcements, spaces as spacesApi, auth, type Space, type Variant } from '../../../../lib/api';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../../../../lib/platform';
import { PresenceAvatars } from '../../../../components/PresenceAvatars';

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

  useEffect(() => {
    auth.session().then(s => { if (s.user?.id) setCurrentUserId(s.user.id); }).catch(() => {});
  }, []);

  useEffect(() => {
    // Pre-fill from template URL params
    const templateSource = searchParams.get('templateSource');
    const templateName = searchParams.get('templateName');
    if (templateSource) setSource(decodeURIComponent(templateSource));
    if (templateName) setTitle(decodeURIComponent(templateName));

    spacesApi.list()
      .then(r => {
        setSpaceList(r.spaces);
        if (r.spaces.length > 0 && r.spaces[0]) {
          setSpaceId(r.spaces[0].id);
        }
      })
      .catch(() => {});
  }, [searchParams]);

  async function handleFormat() {
    if (!title.trim() || !source.trim() || !spaceId) return;
    setLoading(true);
    setError('');
    try {
      const { announcement } = await announcements.create({ spaceId, title, source });
      setAnnouncementId(announcement.id);
      await announcements.format(announcement.id);
      const { variants: v } = await announcements.variants(announcement.id);
      setVariants(v);
      if (v.length > 0 && v[0]) setActiveVariant(v[0].platform);
      setStage('preview');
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
            <label style={labelStyle}>
              Message{' '}
              <span style={{ fontWeight: 400, color: 'var(--color-text-secondary)' }}>(Markdown)</span>
            </label>
            <textarea
              rows={12}
              value={source}
              onChange={e => setSource(e.target.value)}
              style={{ ...inputStyle, fontFamily: 'var(--font-mono, monospace)', resize: 'none' }}
              placeholder="Write your message in Markdown. ChannelOps will format it natively for each platform."
            />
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
            <p style={{ fontSize: 11, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--color-text-secondary)', marginBottom: 10 }}>
              {PLATFORM_LABELS[activeVariant] ?? activeVariant} preview
            </p>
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

          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
            This will send to all live channels in the space. You cannot undo a send.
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
            <button
              onClick={() => handleSend()}
              disabled={loading}
              className="btn btn-primary"
            >
              {loading ? 'Sending…' : 'Send now'}
            </button>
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
