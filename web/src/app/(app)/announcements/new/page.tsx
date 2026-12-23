'use client';

import { useEffect, useRef, useState } from 'react';
import { mayChooseApproval, sendStepFor, submitOptions } from '../../../../lib/submit-options';
import { saveDraft } from '../../../../lib/save-draft';
import { useDraftToContinue, type LoadedDraft } from '../../../../lib/use-draft-to-continue';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  announcements,
  announcementVersions,
  spaces as spacesApi,
  channels as channelsApi,
  auth,
  team,
  aiCompose,
  emailDomains as emailDomainsApi,
  type Space,
  type Variant,
  type EmailDomain,
  type Channel,
  type AnnouncementRecipients,
  type SendConflict,
  ApiConflict,
} from '../../../../lib/api';
import { SendConfirmation } from '../../../../components/SendConfirmation';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../../../../lib/platform';
import { DateTimePicker } from '../../../../components/DateTimePicker';
import { PresenceAvatars } from '../../../../components/PresenceAvatars';
import SendToPicker, { type SendTo } from '../../../../components/SendToPicker';
import RecipientSummary from '../../../../components/RecipientSummary';
import { CostConfirmModal } from '../../../../components/CostConfirmModal';
import { NoChannelNotice } from '../../../../components/NoChannelNotice';
import { ActiveSpaceLine } from '../../../../components/ActiveSpaceLine';
import CampaignChoice from '../../../../components/CampaignChoice';
import { MessageEditor } from '../../../../components/MessageEditor';
import { LivePreviewPanel } from '../../../../components/LivePreviewPanel';
import { AttachmentsField, type Attachment } from '../../../../components/AttachmentsField';
import { CHAR_LIMITS, PREVIEW_CHAR_LIMITS } from '../../../../lib/message-preview';

type Stage = 'compose' | 'preview' | 'confirm';

const DEFAULT_PREVIEW_PLATFORMS = ['slack', 'telegram', 'discord', 'whatsapp'];

const STEPS = [
  { key: 'compose' as Stage, label: 'Compose' },
  { key: 'preview' as Stage, label: 'Preview' },
  { key: 'confirm' as Stage, label: 'Confirm & send' },
];

function levenshtein(a: string, b: string): number {
  const m = a.length,
    n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) if (dp[0]) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (dp[i] && dp[i - 1]) {
        dp[i]![j] =
          a[i - 1] === b[j - 1] ? dp[i - 1]![j - 1]! : 1 + Math.min(dp[i - 1]![j]!, dp[i]![j - 1]!, dp[i - 1]![j - 1]!);
      }
    }
  }
  return dp[m]?.[n] ?? 0;
}

function fileNameOf(url: string): string {
  const last = (url.split('?')[0] ?? url).split('/').pop() ?? url;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

function nextHour(): string {
  return new Date(Math.ceil((Date.now() + 3600_000) / 3600_000) * 3600_000).toISOString();
}

export default function NewAnnouncementPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [stage, setStage] = useState<Stage>('compose');
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('');
  const [spaceId, setSpaceId] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const campaignWas = useRef('');
  const [spaceList, setSpaceList] = useState<Space[]>([]);
  const [announcementId, setAnnouncementId] = useState('');
  const [liveChannelCount, setLiveChannelCount] = useState(0);
  const [sendTo, setSendTo] = useState<SendTo>({ mode: 'all', audienceIds: [], channelIds: [] });
  const draftId = searchParams.get('draftId');
  const continuing = useDraftToContinue(draftId);
  const keepRecipientsFor = useRef('');
  const [recipients, setRecipients] = useState<AnnouncementRecipients | null>(null);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [activeVariant, setActiveVariant] = useState<string>('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [testSent, setTestSent] = useState(false);
  const [requestAck, setRequestAck] = useState(false);
  const [ackDeadline, setAckDeadline] = useState('');
  const [sendAt, setSendAt] = useState('');
  const [trackLinks, setTrackLinks] = useState(false);
  const [conflict, setConflict] = useState<SendConflict | null>(null);
  const [currentUserId, setCurrentUserId] = useState('');
  const [showCostModal, setShowCostModal] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [duplicateWarning, setDuplicateWarning] = useState<{ hoursAgo: number } | null>(null);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const lastSavedSourceRef = useRef('');
  const [isOrgAdmin, setIsOrgAdmin] = useState(false);
  const [distributeToAllSpaces, setDistributeToAllSpaces] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<Array<{ type: string; field: string; message: string }>>([]);
  const [aiSuggestionsLoading, setAiSuggestionsLoading] = useState(false);
  const [aiSuggestionsDismissed, setAiSuggestionsDismissed] = useState(false);
  const [smartSchedule, setSmartSchedule] = useState<{
    recommendedLabel: string;
    confidence: string;
    note: string;
  } | null>(null);
  const [previewPlatform, setPreviewPlatform] = useState<string>('slack');
  const [connectedPlatforms, setConnectedPlatforms] = useState<string[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [spaceHasChannel, setSpaceHasChannel] = useState<boolean | null>(null);
  const [channelsElsewhere, setChannelsElsewhere] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(340);
  const [aiMode, setAiMode] = useState<'draft' | 'improve'>('draft');
  const [aiBrief, setAiBrief] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState('');
  const [aiError, setAiError] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailDomainId, setEmailDomainId] = useState('');
  const [emailDomainOverride, setEmailDomainOverride] = useState(false);
  const [orgDomains, setOrgDomains] = useState<EmailDomain[]>([]);
  const [emailFromPrefix, setEmailFromPrefix] = useState('');
  const [textareaFocused, setTextareaFocused] = useState(false);
  const [confettiParticles, setConfettiParticles] = useState<
    Array<{ id: number; x: number; color: string; delay: number; dur: number; size: number; shape: string }>
  >([]);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    auth
      .session()
      .then((s) => {
        if (s.user?.id) {
          setCurrentUserId(s.user.id);
          team
            .members()
            .then((r) => {
              const me = r.members.find((m) => m.id === s.user!.id);
              if (me?.orgRole === 'org_owner' || me?.orgRole === 'org_admin') setIsOrgAdmin(true);
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, []);

  const loadedDraft = continuing.draft;
  useEffect(() => {
    if (!loadedDraft) return;
    applyDraft(loadedDraft);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- applyDraft only sets state, and the draft is applied once when it loads
  }, [loadedDraft]);

  function applyDraft(d: LoadedDraft) {
    keepRecipientsFor.current = d.spaceId === spaceId ? '' : d.spaceId;
    setTitle((typed) => typed || d.title);
    setSource((typed) => typed || d.source);
    setEmailSubject(d.emailSubject);
    setEmailDomainId(d.emailDomainId);
    setAttachments(
      d.attachmentUrls.map((url) => ({
        name: fileNameOf(url),
        size: 0,
        type: '',
        url,
      })),
    );
    setSpaceId(d.spaceId);
    setSendTo(d.sendTo);
    setCampaignId(d.campaignId);
    campaignWas.current = d.campaignId;
    setAnnouncementId(d.id);
    if (d.sendAt) setSendAt(d.sendAt);
  }

  useEffect(() => {
    const templateSource = searchParams.get('templateSource');
    const templateName = searchParams.get('templateName');
    if (templateSource) setSource(decodeURIComponent(templateSource));
    if (templateName) setTitle(decodeURIComponent(templateName));
    if (searchParams.get('enableAck') === 'true') setRequestAck(true);
    spacesApi
      .list()
      .then((r) => {
        setSpaceList(r.spaces);
        if (r.spaces.length > 0 && r.spaces[0]) setSpaceId((current) => current || r.spaces[0]!.id);
      })
      .catch(() => {});
  }, [searchParams]);

  useEffect(() => {
    if (!announcementId || stage !== 'compose') return;
    const interval = setInterval(
      async () => {
        if (source === lastSavedSourceRef.current || !source.trim()) return;
        setAutoSaveStatus('saving');
        try {
          await announcementVersions.save(announcementId, 'auto');
          lastSavedSourceRef.current = source;
          setAutoSaveStatus('saved');
        } catch {
          setAutoSaveStatus('idle');
        }
      },
      2 * 60 * 1000,
    );
    return () => clearInterval(interval);
  }, [announcementId, source, stage]);

  // Fetch connected live channels for the selected space, derive unique platforms
  useEffect(() => {
    if (!spaceId) return;
    let stale = false;
    if (keepRecipientsFor.current === spaceId) keepRecipientsFor.current = '';
    else setSendTo({ mode: 'all', audienceIds: [], channelIds: [] });
    setChannelsLoading(true);
    setLiveChannelCount(0);
    setConnectedPlatforms([]);
    setSpaceHasChannel(null);
    setChannelsElsewhere(false);
    channelsApi
      .summary(spaceId)
      .then(async (live) => {
        const hasTest = live.total === 0 && (await channelsApi.summary(spaceId, 'test')).total > 0;
        if (stale) return;
        setSpaceHasChannel(live.total > 0 || hasTest);
        if (live.total === 0 && !hasTest) {
          channelsApi
            .list()
            .then((all) => {
              if (!stale) setChannelsElsewhere(all.channels.length > 0);
            })
            .catch(() => {});
        }
        setLiveChannelCount(live.total);
        setConnectedPlatforms(live.platforms);
        setPreviewPlatform((prev) => (live.platforms.includes(prev) ? prev : (live.platforms[0] ?? prev)));
        if (live.platforms.includes('email')) {
          emailDomainsApi
            .list()
            .then((d) => setOrgDomains(d.domains))
            .catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!stale) setChannelsLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [spaceId]);

  // Auto-clear the autosave indicator after 3s
  useEffect(() => {
    if (autoSaveStatus === 'saved') {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = setTimeout(() => setAutoSaveStatus('idle'), 3000);
    }
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [autoSaveStatus]);

  async function handleFormat() {
    if (!title.trim() || !source.trim() || !spaceId) return;
    setLoading(true);
    setError('');
    try {
      const savedId = await saveDraft(announcementId || null, {
        spaceId,
        title,
        source,
        emailSubject,
        emailDomainId,
        attachmentUrls: attachments.map((a) => a.url),
        sendTo,
        campaignId,
        campaignWas: campaignWas.current,
      });
      campaignWas.current = campaignId;
      setAnnouncementId(savedId);
      await announcements.format(savedId);
      setRecipients(await announcements.recipients(savedId));
      const { variants: v } = await announcements.variants(savedId);
      setVariants(v);
      if (v.length > 0 && v[0]) setActiveVariant(v[0].platform);
      setStage('preview');
      setAiSuggestionsLoading(true);
      const base = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';
      Promise.all([
        fetch(`${base}/api/ai/announcements/${savedId}/review`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        })
          .then((r) => r.json() as Promise<{ suggestions?: Array<{ type: string; field: string; message: string }> }>)
          .then((d) => {
            setAiSuggestions(d.suggestions ?? []);
          })
          .catch(() => {}),
        fetch(`${base}/api/ai/announcements/${savedId}/smart-schedule`, { credentials: 'include' })
          .then((r) => r.json() as Promise<{ recommendedLabel?: string; confidence?: string; note?: string }>)
          .then((d) => {
            if (d.recommendedLabel)
              setSmartSchedule({
                recommendedLabel: d.recommendedLabel,
                confidence: d.confidence ?? 'low',
                note: d.note ?? '',
              });
          })
          .catch(() => {}),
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

  const whatsappChannelCount = variants.filter((v) => v.platform === 'whatsapp').length;
  const smsChannelCount = variants.filter((v) => v.platform === 'sms').length;
  const hasPaidChannels = whatsappChannelCount > 0 || smsChannelCount > 0;

  const chosenSpace = spaceList.find((x) => x.id === spaceId);
  const viaApprovalRef = useRef(false);
  const confirmedRef = useRef<('duplicate' | 'volume')[]>([]);

  useEffect(() => {
    setConflict(null);
    confirmedRef.current = [];
  }, [title, source, sendTo, sendAt]);

  async function handleSendClick(forApproval = false) {
    viaApprovalRef.current = forApproval;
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
      const recent = await announcements.list({ status: 'sent', limit: 100 });
      const cutoff = Date.now() - 2 * 60 * 60 * 1000;
      for (const ann of recent.announcements ?? []) {
        if (ann.status === 'sent' && ann.source && new Date(ann.sendAt ?? ann.createdAt).getTime() > cutoff) {
          const similarity =
            ann.source.length > 0
              ? 1 - levenshtein(source.trim(), ann.source.trim()) / Math.max(source.length, ann.source.length)
              : 0;
          if (similarity > 0.8) {
            const hoursAgo = Math.round((Date.now() - new Date(ann.sendAt ?? ann.createdAt).getTime()) / 3600_000);
            setDuplicateWarning({ hoursAgo });
            return true;
          }
        }
      }
    } catch {
      /* non-critical */
    }
    return false;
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

  async function handleSend(confirm: ('duplicate' | 'volume')[] = [], forApproval = viaApprovalRef.current) {
    setLoading(true);
    setError('');
    setConflict(null);
    try {
      const updateFields: Record<string, unknown> = {};
      if (trackLinks) updateFields['trackLinks'] = true;
      if (requestAck) {
        updateFields['requestAck'] = true;
        if (ackDeadline) updateFields['ackDeadlineAt'] = new Date(ackDeadline).toISOString();
      }
      if (Object.keys(updateFields).length > 0) {
        await announcements.update(announcementId, updateFields as Parameters<typeof announcements.update>[1]);
      }
      const opts = submitOptions({ sendAt, force: false, forApproval, confirm });
      await announcements.submit(announcementId, opts);
      if (!requestAck) {
        try {
          const prev = parseInt(localStorage.getItem('co_ack_nudge') ?? '0', 10) || 0;
          localStorage.setItem('co_ack_nudge', String(prev + 1));
        } catch {
          /* ignore */
        }
      }
      spawnConfetti();
      await new Promise((r) => setTimeout(r, 600));
      router.push('/announcements');
    } catch (err) {
      if (err instanceof ApiConflict) {
        setConflict(err.body);
        confirmedRef.current = confirm;
        return;
      }
      const msg = err instanceof Error ? err.message : '';
      setError(msg || 'Send failed');
    } finally {
      setLoading(false);
    }
  }

  const stageIdx = STEPS.findIndex((s) => s.key === stage);
  const len = source.length;
  const noChannel = spaceHasChannel === false;
  const sendToReady = sendTo.mode === 'all' || sendTo.audienceIds.length + sendTo.channelIds.length > 0;
  const canFormat =
    !loading && !noChannel && sendToReady && title.trim().length > 0 && source.trim().length > 0 && spaceId.length > 0;

  const previewPlatforms = connectedPlatforms.length > 0 ? connectedPlatforms : DEFAULT_PREVIEW_PLATFORMS;

  function spawnConfetti() {
    const colors = ['#C84000', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899', '#F97316'];
    const particles = Array.from({ length: 55 }, (_, i) => ({
      id: i,
      x: 10 + Math.random() * 80,
      color: colors[i % colors.length]!,
      delay: Math.random() * 0.5,
      dur: 0.8 + Math.random() * 0.7,
      size: 6 + Math.random() * 6,
      shape: Math.random() > 0.5 ? 'circle' : 'rect',
    }));
    setConfettiParticles(particles);
    setTimeout(() => setConfettiParticles([]), 2500);
  }

  const activeText = variants.find((v) => v.platform === activeVariant)?.payload.text ?? '';
  const previewLimit = PREVIEW_CHAR_LIMITS[activeVariant] ?? null;
  const previewLen = activeText.length;
  const previewOver = previewLimit !== null && previewLen > previewLimit;
  const previewNear = previewLimit !== null && previewLen > previewLimit * 0.8 && !previewOver;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      {/* ── Confetti overlay ── */}
      {confettiParticles.length > 0 && (
        <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 9999, overflow: 'hidden' }}>
          {confettiParticles.map((p) => (
            <div
              key={p.id}
              style={{
                position: 'absolute',
                top: -16,
                left: `${p.x}%`,
                width: p.size,
                height: p.size,
                borderRadius: p.shape === 'circle' ? '50%' : '2px',
                background: p.color,
                animation: `confetti-fall ${p.dur}s ease-in ${p.delay}s forwards`,
              }}
            />
          ))}
        </div>
      )}

      {/* ── Sticky header strip ── */}
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 20,
          background: 'var(--color-surface)',
          borderBottom: '1px solid var(--color-border)',
          padding: '0 24px',
          height: 52,
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          flexShrink: 0,
        }}
      >
        {/* Back link */}
        <Link
          href="/announcements"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 13,
            color: 'var(--color-text-secondary)',
            textDecoration: 'none',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 11L5 7l4-4" />
          </svg>
          Announcements
        </Link>

        <div style={{ width: 1, height: 18, background: 'var(--color-border)', flexShrink: 0 }} />

        {/* Stepper */}
        <div style={{ display: 'flex', alignItems: 'center', flex: 1, maxWidth: 440 }}>
          {STEPS.map((step, i) => {
            const done = i < stageIdx;
            const active = i === stageIdx;
            return (
              <div
                key={step.key}
                style={{ display: 'flex', alignItems: 'center', flex: i < STEPS.length - 1 ? 1 : 'none' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                  <div
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 10,
                      fontWeight: 700,
                      background: done ? '#059669' : active ? '#C84000' : 'transparent',
                      border: `2px solid ${done ? '#059669' : active ? '#C84000' : 'var(--color-border)'}`,
                      color: done || active ? '#fff' : 'var(--color-text-disabled)',
                      transition: 'all 200ms',
                      flexShrink: 0,
                    }}
                  >
                    {done ? (
                      <svg
                        width="9"
                        height="9"
                        viewBox="0 0 9 9"
                        fill="none"
                        stroke="white"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M1.5 4.5l2 2 4-4" />
                      </svg>
                    ) : (
                      i + 1
                    )}
                  </div>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: active ? 600 : 400,
                      whiteSpace: 'nowrap',
                      color: done
                        ? 'var(--color-text-secondary)'
                        : active
                          ? 'var(--color-text)'
                          : 'var(--color-text-disabled)',
                    }}
                  >
                    {step.label}
                  </span>
                </div>
                {i < STEPS.length - 1 && (
                  <div
                    style={{
                      flex: 1,
                      height: 1.5,
                      margin: '0 10px',
                      background: done ? '#059669' : 'var(--color-border)',
                      borderRadius: 2,
                      transition: 'background 300ms',
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Right: autosave + presence */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginLeft: 'auto', flexShrink: 0 }}>
          {autoSaveStatus === 'saving' && (
            <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Saving…</span>
          )}
          {autoSaveStatus === 'saved' && (
            <span
              key="saved"
              className="fade-up-in"
              style={{ fontSize: 11, color: '#059669', display: 'flex', alignItems: 'center', gap: 4 }}
            >
              <svg
                width="10"
                height="10"
                viewBox="0 0 10 10"
                fill="none"
                stroke="#059669"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M1.5 5l2.5 2.5 5-5" />
              </svg>
              Saved
            </span>
          )}
          {announcementId && currentUserId && (
            <PresenceAvatars announcementId={announcementId} currentUserId={currentUserId} />
          )}
        </div>
      </div>

      {/* ── Compose stage ── */}
      {stage === 'compose' && (
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            flex: 1,
            maxWidth: 1440,
            width: '100%',
            marginLeft: 'auto',
            marginRight: 'auto',
          }}
        >
          {/* Left: editor panel */}
          <div style={{ flex: 1, minWidth: 0, padding: '36px 40px 56px' }}>
            <h1
              style={{
                margin: '0 0 6px',
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: '-0.02em',
                color: 'var(--color-text)',
                opacity: textareaFocused ? 0.55 : 1,
                transition: 'opacity 300ms ease',
              }}
            >
              New announcement
            </h1>
            <div style={{ marginBottom: 22 }}>
              <ActiveSpaceLine label="Sending in" />
            </div>

            {continuing.state === 'failed' && (
              <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
                Could not open that draft. Reload the page to try again.
              </p>
            )}
            {continuing.state === 'unavailable' && (
              <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
                That draft is no longer available. <Link href="/announcements">Back to announcements</Link>
              </p>
            )}

            {noChannel && (
              <NoChannelNotice
                channelsElsewhere={channelsElsewhere}
                canConnect={isOrgAdmin}
                {...(spaceList.length > 1 ? { spaceName: spaceList.find((x) => x.id === spaceId)?.name ?? '' } : {})}
              />
            )}

            {/* Space selector */}
            {spaceList.length > 1 && (
              <div style={{ marginBottom: 22, opacity: textareaFocused ? 0.55 : 1, transition: 'opacity 300ms ease' }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: 'var(--color-text-secondary)',
                    marginBottom: 6,
                  }}
                >
                  Space
                </label>
                <select
                  value={spaceId}
                  disabled={draftId !== null}
                  onChange={(e) => {
                    setSpaceId(e.target.value);
                    setAnnouncementId('');
                  }}
                  style={{
                    padding: '8px 12px',
                    border: '1.5px solid var(--color-border)',
                    borderRadius: 8,
                    fontSize: 13,
                    background: 'var(--color-surface)',
                    color: 'var(--color-text)',
                    outline: 'none',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  {spaceList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Title */}
            <div style={{ marginBottom: 24, opacity: textareaFocused ? 0.55 : 1, transition: 'opacity 300ms ease' }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  color: 'var(--color-text-secondary)',
                  marginBottom: 6,
                }}
              >
                Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Q4 infrastructure update"
                style={{
                  width: '100%',
                  padding: '11px 14px',
                  boxSizing: 'border-box',
                  border: '1.5px solid var(--color-border)',
                  borderRadius: 9,
                  fontSize: 15,
                  fontWeight: 500,
                  color: 'var(--color-text)',
                  background: 'var(--color-surface)',
                  outline: 'none',
                  transition: 'border-color 150ms',
                  fontFamily: 'inherit',
                }}
                onFocus={(e) => (e.currentTarget.style.borderColor = '#C84000')}
                onBlur={(e) => (e.currentTarget.style.borderColor = 'var(--color-border)')}
              />
            </div>

            <CampaignChoice spaceId={spaceId} value={campaignId} onChange={setCampaignId} />

            {/* Email subject — only when email channel is connected */}
            {connectedPlatforms.includes('email') && (
              <div style={{ marginBottom: 24, opacity: textareaFocused ? 0.55 : 1, transition: 'opacity 300ms ease' }}>
                <label
                  style={{
                    display: 'block',
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: 'var(--color-text-secondary)',
                    marginBottom: 6,
                  }}
                >
                  Email subject
                  <span
                    style={{
                      marginLeft: 6,
                      fontSize: 10,
                      fontWeight: 400,
                      textTransform: 'none',
                      color: 'var(--color-text-muted)',
                      letterSpacing: 0,
                    }}
                  >
                    overrides title for email delivery
                  </span>
                </label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                  placeholder={title || 'e.g. Action required: update your config by Dec 1'}
                  style={{
                    width: '100%',
                    padding: '11px 14px',
                    boxSizing: 'border-box',
                    border: '1.5px solid var(--color-border)',
                    borderRadius: 9,
                    fontSize: 14,
                    color: 'var(--color-text)',
                    background: 'var(--color-surface)',
                    outline: 'none',
                    transition: 'border-color 150ms',
                    fontFamily: 'inherit',
                  }}
                  onFocus={(e) => (e.currentTarget.style.borderColor = '#C84000')}
                  onBlur={(e) => (e.currentTarget.style.borderColor = 'var(--color-border)')}
                />
                <p style={{ margin: '5px 0 0', fontSize: 11, color: 'var(--color-text-muted)', lineHeight: 1.5 }}>
                  Leave blank to use the title as the subject line.
                </p>
              </div>
            )}

            {/* Email sender display + override */}
            {connectedPlatforms.includes('email') &&
              (() => {
                const verifiedDomains = orgDomains.filter((d) => d.status === 'verified');
                const selectedDomain =
                  verifiedDomains.find((d) => d.id === emailDomainId) ?? verifiedDomains[0] ?? null;
                const effectiveAddr = selectedDomain
                  ? `${emailFromPrefix.trim() || selectedDomain.fromAddress || 'noreply'}@${selectedDomain.domain}`
                  : null;
                return (
                  <div
                    style={{ marginBottom: 24, opacity: textareaFocused ? 0.55 : 1, transition: 'opacity 300ms ease' }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        marginBottom: emailDomainOverride ? 10 : 0,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          letterSpacing: '0.07em',
                          textTransform: 'uppercase',
                          color: 'var(--color-text-secondary)',
                        }}
                      >
                        Sending from
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                        {effectiveAddr ?? 'platform default'}
                      </span>
                      {verifiedDomains.length > 0 && (
                        <button
                          onClick={() => setEmailDomainOverride((v) => !v)}
                          style={{
                            fontSize: 11,
                            color: '#C84000',
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            padding: '0 4px',
                            textDecoration: 'underline',
                          }}
                        >
                          {emailDomainOverride ? 'hide' : 'change'}
                        </button>
                      )}
                    </div>
                    {emailDomainOverride && (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                          padding: '12px',
                          borderRadius: 8,
                          border: '1px solid var(--color-border)',
                          background: 'var(--color-surface-subtle)',
                        }}
                      >
                        <div>
                          <label
                            style={{
                              display: 'block',
                              fontSize: 11,
                              fontWeight: 600,
                              marginBottom: 4,
                              color: 'var(--color-text-secondary)',
                            }}
                          >
                            Domain
                          </label>
                          <select
                            value={emailDomainId}
                            onChange={(e) => setEmailDomainId(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '7px 10px',
                              borderRadius: 6,
                              border: '1px solid var(--color-border)',
                              fontSize: 13,
                              background: 'var(--color-surface)',
                              color: 'var(--color-text)',
                            }}
                          >
                            <option value="">Space / org default</option>
                            {verifiedDomains.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.domain}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label
                            style={{
                              display: 'block',
                              fontSize: 11,
                              fontWeight: 600,
                              marginBottom: 4,
                              color: 'var(--color-text-secondary)',
                            }}
                          >
                            From prefix (optional)
                          </label>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <input
                              value={emailFromPrefix}
                              onChange={(e) => setEmailFromPrefix(e.target.value)}
                              placeholder={selectedDomain?.fromAddress || 'noreply'}
                              style={{
                                flex: 1,
                                padding: '7px 10px',
                                borderRadius: 6,
                                border: '1px solid var(--color-border)',
                                fontSize: 13,
                                background: 'var(--color-surface)',
                                color: 'var(--color-text)',
                              }}
                            />
                            {selectedDomain && (
                              <span
                                style={{ fontSize: 12, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}
                              >
                                @{selectedDomain.domain}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

            <MessageEditor
              source={source}
              setSource={setSource}
              platforms={connectedPlatforms}
              onFocusChange={setTextareaFocused}
              aiButton={
                <button
                  type="button"
                  className={!source.trim() && !aiPanelOpen ? 'ai-btn-pulse' : undefined}
                  onClick={() => {
                    setAiPanelOpen((p) => !p);
                    setAiSuggestion('');
                    setAiError('');
                    setAiMode(source.trim() ? 'improve' : 'draft');
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 12,
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: aiPanelOpen ? '#C84000' : 'rgba(200,64,0,0.08)',
                    border: '1px solid rgba(200,64,0,0.2)',
                    color: aiPanelOpen ? '#fff' : '#C84000',
                    cursor: 'pointer',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    transition: 'background 0.15s, color 0.15s',
                  }}
                >
                  <span style={{ fontSize: 13 }}>✦</span> AI Write
                </button>
              }
              aiPanel={
                aiPanelOpen && (
                  <div
                    style={{
                      padding: '14px 16px',
                      borderBottom: '1px solid var(--color-border)',
                      background: 'rgba(200,64,0,0.03)',
                    }}
                  >
                    {/* Mode tabs */}
                    <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                      {(['draft', 'improve'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            setAiMode(m);
                            setAiSuggestion('');
                            setAiError('');
                          }}
                          style={{
                            fontSize: 12,
                            padding: '3px 12px',
                            borderRadius: 5,
                            background: aiMode === m ? '#C84000' : 'transparent',
                            border: `1px solid ${aiMode === m ? '#C84000' : 'var(--color-border)'}`,
                            color: aiMode === m ? '#fff' : 'var(--color-text-secondary)',
                            cursor: 'pointer',
                            fontWeight: 600,
                          }}
                        >
                          {m === 'draft' ? 'Draft for me' : 'Improve this'}
                        </button>
                      ))}
                    </div>

                    {aiMode === 'draft' ? (
                      <div>
                        <textarea
                          rows={2}
                          value={aiBrief}
                          onChange={(e) => setAiBrief(e.target.value)}
                          placeholder="Describe your announcement in a sentence or two — e.g. 'Maintenance window Nov 15, 2hr downtime, partners need to update their config by Dec 1.'"
                          style={{
                            width: '100%',
                            padding: '8px 10px',
                            boxSizing: 'border-box',
                            border: '1px solid var(--color-border)',
                            borderRadius: 6,
                            fontSize: 13,
                            lineHeight: 1.5,
                            resize: 'none',
                            marginBottom: 8,
                            color: 'var(--color-text)',
                            background: 'var(--color-surface)',
                            outline: 'none',
                          }}
                          onFocus={(e) => {
                            e.currentTarget.style.borderColor = '#C84000';
                          }}
                          onBlur={(e) => {
                            e.currentTarget.style.borderColor = 'var(--color-border)';
                          }}
                        />
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            disabled={aiLoading || !aiBrief.trim()}
                            onClick={async () => {
                              setAiLoading(true);
                              setAiError('');
                              setAiSuggestion('');
                              try {
                                const r = await aiCompose.draft(aiBrief);
                                setAiSuggestion(r.content);
                              } catch (e) {
                                setAiError(e instanceof Error ? e.message : 'AI error');
                              } finally {
                                setAiLoading(false);
                              }
                            }}
                            style={{
                              padding: '7px 18px',
                              borderRadius: 6,
                              background: aiLoading || !aiBrief.trim() ? '#E5E3DF' : '#C84000',
                              color: aiLoading || !aiBrief.trim() ? '#9CA3AF' : '#fff',
                              border: 'none',
                              cursor: aiLoading || !aiBrief.trim() ? 'not-allowed' : 'pointer',
                              fontSize: 13,
                              fontWeight: 600,
                            }}
                          >
                            {aiLoading ? 'Writing…' : 'Generate →'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)', flex: 1 }}>
                          AI will rewrite your current message — clearer, more direct, same intent.
                        </p>
                        <button
                          type="button"
                          disabled={aiLoading || !source.trim()}
                          onClick={async () => {
                            setAiLoading(true);
                            setAiError('');
                            setAiSuggestion('');
                            try {
                              const r = await aiCompose.improve(source);
                              setAiSuggestion(r.content);
                            } catch (e) {
                              setAiError(e instanceof Error ? e.message : 'AI error');
                            } finally {
                              setAiLoading(false);
                            }
                          }}
                          style={{
                            padding: '8px 16px',
                            borderRadius: 6,
                            flexShrink: 0,
                            background: aiLoading || !source.trim() ? '#E5E3DF' : '#C84000',
                            color: aiLoading || !source.trim() ? '#9CA3AF' : '#fff',
                            border: 'none',
                            cursor: aiLoading || !source.trim() ? 'not-allowed' : 'pointer',
                            fontSize: 13,
                            fontWeight: 600,
                          }}
                        >
                          {aiLoading ? 'Improving…' : 'Improve →'}
                        </button>
                      </div>
                    )}

                    {aiError && <p style={{ margin: '8px 0 0', fontSize: 12, color: '#DC2626' }}>{aiError}</p>}

                    {/* Suggestion preview + accept/discard */}
                    {aiSuggestion && (
                      <div
                        style={{
                          marginTop: 12,
                          border: '1px solid rgba(200,64,0,0.2)',
                          borderRadius: 8,
                          background: 'var(--color-surface)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            padding: '8px 12px',
                            borderBottom: '1px solid var(--color-border)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                          }}
                        >
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              color: '#C84000',
                              textTransform: 'uppercase',
                              letterSpacing: '0.06em',
                            }}
                          >
                            ✦ AI suggestion
                          </span>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => {
                                setSource(aiSuggestion);
                                setAiSuggestion('');
                                setAiPanelOpen(false);
                              }}
                              style={{
                                fontSize: 12,
                                padding: '3px 12px',
                                borderRadius: 5,
                                background: '#C84000',
                                color: '#fff',
                                border: 'none',
                                cursor: 'pointer',
                                fontWeight: 600,
                              }}
                            >
                              Use this
                            </button>
                            <button
                              type="button"
                              onClick={() => setAiSuggestion('')}
                              style={{
                                fontSize: 12,
                                padding: '3px 12px',
                                borderRadius: 5,
                                background: 'transparent',
                                color: 'var(--color-text-secondary)',
                                border: '1px solid var(--color-border)',
                                cursor: 'pointer',
                              }}
                            >
                              Discard
                            </button>
                          </div>
                        </div>
                        <div
                          style={{
                            padding: '12px 14px',
                            fontSize: 13,
                            lineHeight: 1.65,
                            maxHeight: 220,
                            overflowY: 'auto',
                            whiteSpace: 'pre-wrap',
                            fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                            color: 'var(--color-text)',
                          }}
                        >
                          {aiSuggestion}
                        </div>
                      </div>
                    )}
                  </div>
                )
              }
            />

            <AttachmentsField value={attachments} onChange={setAttachments} />

            {error && (
              <div
                style={{
                  padding: '10px 14px',
                  background: 'var(--color-error-light)',
                  border: '1px solid #FECACA',
                  borderRadius: 8,
                  fontSize: 13,
                  color: 'var(--color-error)',
                  marginBottom: 20,
                }}
              >
                {error}
              </div>
            )}

            {liveChannelCount > 0 && (
              <div style={{ marginBottom: 20 }}>
                <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>Send to</p>
                <SendToPicker
                  spaceId={spaceId}
                  value={sendTo}
                  onChange={setSendTo}
                  {...(continuing.draft && { knownChannels: continuing.draft.channels })}
                />
              </div>
            )}

            {/* Format CTA */}
            <button
              onClick={() => void handleFormat()}
              disabled={!canFormat}
              title={canFormat ? undefined : noChannel ? 'Connect a channel first' : 'Add a title and a message first'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '13px 28px',
                background: canFormat ? '#C84000' : 'var(--color-border)',
                color: canFormat ? '#fff' : 'var(--color-text-disabled)',
                border: 'none',
                borderRadius: 10,
                cursor: canFormat ? 'pointer' : 'not-allowed',
                fontSize: 14,
                fontWeight: 700,
                letterSpacing: '-0.01em',
                transition: 'all 150ms',
                boxShadow: canFormat ? '0 2px 10px rgba(200,64,0,0.3)' : 'none',
              }}
            >
              {loading ? (
                <>
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: '50%',
                      border: '2px solid rgba(255,255,255,0.3)',
                      borderTopColor: '#fff',
                      display: 'inline-block',
                      flexShrink: 0,
                      animation: 'spin 0.7s linear infinite',
                    }}
                  />
                  Formatting…
                </>
              ) : (
                <>
                  Format for all channels
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 8h10M9 4l4 4-4 4" />
                  </svg>
                </>
              )}
            </button>
          </div>

          <LivePreviewPanel
            platforms={previewPlatforms}
            platform={previewPlatform}
            onPlatform={setPreviewPlatform}
            loading={channelsLoading}
            source={source}
            width={previewWidth}
            onWidth={setPreviewWidth}
          />
        </div>
      )}

      {/* ── Preview stage ── */}
      {stage === 'preview' && (
        <div
          style={{ maxWidth: 860, margin: '0 auto', padding: '36px 32px 56px', width: '100%', boxSizing: 'border-box' }}
        >
          {/* AI Review */}
          {!aiSuggestionsDismissed && (aiSuggestionsLoading || aiSuggestions.length > 0 || smartSchedule) && (
            <div
              style={{
                background: '#F0F9FF',
                border: '1px solid #BAE6FD',
                borderRadius: 10,
                padding: '14px 18px',
                marginBottom: 24,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#0369A1' }}>✦ AI Review</span>
                <button
                  onClick={() => setAiSuggestionsDismissed(true)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#64748B',
                    fontSize: 20,
                    lineHeight: 1,
                    padding: 0,
                  }}
                >
                  ×
                </button>
              </div>
              {aiSuggestionsLoading && (
                <p style={{ fontSize: 13, color: '#64748B', margin: 0 }}>Reviewing your message…</p>
              )}
              {!aiSuggestionsLoading && aiSuggestions.length === 0 && !smartSchedule && (
                <p style={{ fontSize: 13, color: '#15803D', margin: 0 }}>✓ Looks good — no suggestions.</p>
              )}
              {aiSuggestions.map((s, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 6 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '2px 6px',
                      borderRadius: 4,
                      background: s.type === 'warning' ? '#FEF3C7' : '#EFF6FF',
                      color: s.type === 'warning' ? '#92400E' : '#1D4ED8',
                      flexShrink: 0,
                    }}
                  >
                    {s.type === 'warning' ? '⚠' : 'ℹ'} {s.field}
                  </span>
                  <span style={{ fontSize: 13, color: '#0F172A' }}>{s.message}</span>
                </div>
              ))}
              {smartSchedule && (
                <div
                  style={{
                    marginTop: aiSuggestions.length > 0 ? 8 : 0,
                    paddingTop: aiSuggestions.length > 0 ? 8 : 0,
                    borderTop: aiSuggestions.length > 0 ? '1px solid #BAE6FD' : 'none',
                    fontSize: 13,
                    color: '#0369A1',
                  }}
                >
                  <strong>Best send time:</strong> {smartSchedule.recommendedLabel}
                  <span
                    style={{
                      marginLeft: 8,
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '1px 5px',
                      borderRadius: 3,
                      background: '#E0F2FE',
                      color: '#0369A1',
                      textTransform: 'uppercase',
                    }}
                  >
                    {smartSchedule.confidence} confidence
                  </span>
                  <p style={{ margin: '4px 0 0', color: '#64748B', fontSize: 12 }}>{smartSchedule.note}</p>
                </div>
              )}
            </div>
          )}

          {/* Title + actions row */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 16,
              marginBottom: 24,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <h2
                style={{
                  margin: '0 0 4px',
                  fontSize: 20,
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  color: 'var(--color-text)',
                }}
              >
                {title}
              </h2>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
                {variants.length} platform{variants.length !== 1 ? 's' : ''} — review how it looks on each before
                sending
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
              <button
                onClick={() => void handleTestSend()}
                disabled={loading}
                className="btn btn-secondary"
                style={{ fontSize: 13 }}
              >
                {loading ? 'Sending…' : testSent ? '↺ Send test again' : 'Send test'}
              </button>
              <button
                onClick={() => setStage('confirm')}
                disabled={loading}
                className="btn btn-primary"
                style={{ fontSize: 13 }}
              >
                Review & send →
              </button>
            </div>
          </div>

          {testSent && (
            <div
              style={{
                padding: '10px 14px',
                background: 'var(--color-success-light)',
                border: '1px solid #A7F3D0',
                borderRadius: 8,
                fontSize: 13,
                color: 'var(--color-success)',
                marginBottom: 16,
              }}
            >
              ✓ Test sent to your test channels.
            </div>
          )}
          {error && (
            <div
              style={{
                padding: '10px 14px',
                background: 'var(--color-error-light)',
                border: '1px solid #FECACA',
                borderRadius: 8,
                fontSize: 13,
                color: 'var(--color-error)',
                marginBottom: 16,
              }}
            >
              {error}
            </div>
          )}

          {/* Platform tabs */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 20 }}>
            {variants.map((v) => (
              <button
                key={v.platform}
                onClick={() => setActiveVariant(v.platform)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '8px 16px',
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: 'pointer',
                  transition: 'all 100ms',
                  background: activeVariant === v.platform ? '#C84000' : 'var(--color-surface)',
                  border: `1.5px solid ${activeVariant === v.platform ? '#C84000' : 'var(--color-border)'}`,
                  color: activeVariant === v.platform ? '#fff' : 'var(--color-text-secondary)',
                }}
              >
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background:
                      activeVariant === v.platform
                        ? 'rgba(255,255,255,0.7)'
                        : (PLATFORM_COLORS[v.platform] ?? '#6B7280'),
                    flexShrink: 0,
                  }}
                />
                {PLATFORM_LABELS[v.platform] ?? v.platform}
              </button>
            ))}
          </div>

          {/* Formatted output preview */}
          <div
            style={{
              background: 'var(--color-surface)',
              border: '1.5px solid var(--color-border)',
              borderRadius: 12,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '12px 20px',
                borderBottom: '1px solid var(--color-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'var(--color-bg)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: PLATFORM_COLORS[activeVariant] ?? '#6B7280',
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  {PLATFORM_LABELS[activeVariant] ?? activeVariant} — formatted output
                </span>
              </div>
              {previewLimit !== null && (
                <span
                  style={{
                    fontSize: 11,
                    padding: '2px 10px',
                    borderRadius: 5,
                    fontWeight: 500,
                    color: previewOver ? '#DC2626' : previewNear ? '#D97706' : 'var(--color-text-disabled)',
                    background: previewOver
                      ? 'rgba(220,38,38,0.08)'
                      : previewNear
                        ? 'rgba(217,119,6,0.08)'
                        : 'transparent',
                    border: `1px solid ${previewOver ? 'rgba(220,38,38,0.2)' : previewNear ? 'rgba(217,119,6,0.2)' : 'var(--color-border)'}`,
                  }}
                >
                  {previewLen.toLocaleString()} / {previewLimit.toLocaleString()}
                  {previewOver && ' ✗ truncated'}
                  {previewNear && ' ⚠'}
                  {activeVariant === 'sms' &&
                    previewLen > 0 &&
                    ` · ${Math.ceil(previewLen / 153)} part${Math.ceil(previewLen / 153) !== 1 ? 's' : ''}`}
                </span>
              )}
            </div>
            <pre
              style={{
                fontSize: 13,
                color: 'var(--color-text)',
                fontFamily: 'var(--font-mono, monospace)',
                whiteSpace: 'pre-wrap',
                lineHeight: 1.75,
                margin: 0,
                padding: '22px 24px',
              }}
            >
              {activeText}
            </pre>
          </div>
        </div>
      )}

      {/* ── Confirm stage ── */}
      {stage === 'confirm' && (
        <div
          style={{ maxWidth: 580, margin: '0 auto', padding: '36px 32px 56px', width: '100%', boxSizing: 'border-box' }}
        >
          <button
            onClick={() => setStage('preview')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--color-text-secondary)',
              fontSize: 13,
              padding: 0,
              marginBottom: 28,
            }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 11L5 7l4-4" />
            </svg>
            Back to preview
          </button>

          {/* Summary */}
          <div
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 12,
              padding: '20px 24px',
              marginBottom: 20,
            }}
          >
            <h3
              style={{
                margin: '0 0 4px',
                fontSize: 16,
                fontWeight: 700,
                color: 'var(--color-text)',
                letterSpacing: '-0.01em',
              }}
            >
              {title}
            </h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
              Sending to {variants.length} platform{variants.length !== 1 ? 's' : ''}
            </p>
            {recipients && (
              <div style={{ margin: '0 0 14px' }}>
                <RecipientSummary
                  mode={recipients.mode}
                  audienceIds={recipients.audienceIds}
                  count={recipients.count}
                  channels={recipients.channels}
                />
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {variants.map((v) => (
                <span
                  key={v.platform}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '3px 10px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 500,
                    background: 'var(--color-bg)',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text)',
                  }}
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: PLATFORM_COLORS[v.platform] ?? '#6B7280',
                      flexShrink: 0,
                    }}
                  />
                  {PLATFORM_LABELS[v.platform] ?? v.platform}
                </span>
              ))}
            </div>
          </div>

          {/* Schedule */}
          <div style={{ marginBottom: 12 }}>
            <div
              style={{
                padding: '14px 18px',
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: sendAt !== '' ? '10px 10px 0 0' : 10,
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={sendAt !== ''}
                  onChange={(e) => setSendAt(e.target.checked ? nextHour() : '')}
                  style={{ width: 16, height: 16, cursor: 'pointer', accentColor: '#C84000' }}
                />
                <div>
                  <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--color-text)' }}>Schedule for later</div>
                  {sendAt === '' && (
                    <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 1 }}>
                      Leave unchecked to send immediately
                    </div>
                  )}
                </div>
              </label>
            </div>
            {sendAt !== '' && (
              <div
                style={{
                  padding: '12px 18px',
                  background: 'var(--color-bg)',
                  border: '1px solid var(--color-border)',
                  borderTop: 'none',
                  borderRadius: '0 0 10px 10px',
                }}
              >
                <DateTimePicker label="Send time" value={sendAt} onChange={setSendAt} min={new Date()} />
              </div>
            )}
          </div>

          {/* Ack nudge */}
          {!requestAck &&
            (() => {
              let nudgeCount = 0;
              try {
                nudgeCount = parseInt(localStorage.getItem('co_ack_nudge') ?? '0', 10) || 0;
              } catch {
                /* ignore */
              }
              if (nudgeCount >= 5) return null;
              return (
                <div
                  style={{
                    fontSize: 12,
                    color: '#1D4ED8',
                    background: '#EFF6FF',
                    border: '1px solid #BFDBFE',
                    borderRadius: 8,
                    padding: '10px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: 12,
                  }}
                >
                  <span>ℹ</span>
                  <span style={{ flex: 1 }}>Enable confirmation tracking to know if partners acted on this.</span>
                  <button
                    onClick={() => setRequestAck(true)}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: '#1D4ED8',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      textDecoration: 'underline',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Enable
                  </button>
                </div>
              );
            })()}

          {/* Request ack */}
          <div
            style={{
              padding: '14px 18px',
              borderRadius: 10,
              border: requestAck ? '1.5px solid rgba(59,130,246,0.4)' : '1px solid var(--color-border)',
              background: requestAck ? 'rgba(59,130,246,0.04)' : 'var(--color-surface)',
              marginBottom: 12,
              transition: 'all 150ms',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={requestAck}
                onChange={(e) => setRequestAck(e.target.checked)}
                style={{ width: 16, height: 16, cursor: 'pointer', marginTop: 2, accentColor: '#C84000' }}
              />
              <div>
                <p style={{ fontSize: 14, fontWeight: 500, margin: '0 0 2px', color: 'var(--color-text)' }}>
                  Request confirmation
                </p>
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0, lineHeight: 1.5 }}>
                  Recipients confirm they read or acted on this. Reminders send automatically until everyone responds.
                </p>
              </div>
            </label>
            {requestAck && (
              <div style={{ marginTop: 12, marginLeft: 26 }}>
                <label
                  style={{
                    fontSize: 12,
                    fontWeight: 500,
                    display: 'block',
                    marginBottom: 4,
                    color: 'var(--color-text)',
                  }}
                >
                  Deadline (optional)
                </label>
                <DateTimePicker
                  label="Confirmation deadline"
                  value={ackDeadline}
                  onChange={setAckDeadline}
                  min={new Date()}
                  clearable
                />
                <p style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 6 }}>
                  ChannelOps follows up every 24 h until all targets confirm or the deadline passes.
                </p>
                <p style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 6 }}>
                  Slack, Telegram and email confirm with a button or link. Other platforms get a link in the message. A
                  channel with no partner confirms for itself.
                </p>
              </div>
            )}
          </div>

          {/* Link tracking */}
          <div
            style={{
              padding: '14px 18px',
              borderRadius: 10,
              border: trackLinks ? '1.5px solid rgba(59,130,246,0.4)' : '1px solid var(--color-border)',
              background: trackLinks ? 'rgba(59,130,246,0.04)' : 'var(--color-surface)',
              marginBottom: 12,
              transition: 'all 150ms',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={trackLinks}
                onChange={(e) => setTrackLinks(e.target.checked)}
                style={{ width: 16, height: 16, cursor: 'pointer', marginTop: 2, accentColor: '#C84000' }}
              />
              <div>
                <p style={{ fontSize: 14, fontWeight: 500, margin: '0 0 2px', color: 'var(--color-text)' }}>
                  Track link clicks
                </p>
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0 }}>
                  Links will be replaced with tracked short links. See who clicked what.
                </p>
              </div>
            </label>
          </div>

          {/* Distribute to all spaces */}
          {isOrgAdmin && spaceList.length > 1 && (
            <div
              style={{
                padding: '14px 18px',
                borderRadius: 10,
                border: distributeToAllSpaces ? '1.5px solid rgba(200,64,0,0.4)' : '1px solid var(--color-border)',
                background: distributeToAllSpaces ? 'rgba(200,64,0,0.04)' : 'var(--color-surface)',
                marginBottom: 20,
                transition: 'all 150ms',
              }}
            >
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={distributeToAllSpaces}
                  onChange={(e) => setDistributeToAllSpaces(e.target.checked)}
                  style={{ width: 16, height: 16, cursor: 'pointer', marginTop: 2, accentColor: '#C84000' }}
                />
                <div>
                  <p style={{ fontSize: 14, fontWeight: 500, margin: '0 0 2px', color: 'var(--color-text)' }}>
                    Distribute to all Spaces
                  </p>
                  <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0 }}>
                    Copies this announcement as a draft into every active Space. Operators in each Space can review and
                    send.
                  </p>
                </div>
              </label>
            </div>
          )}

          <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 20, lineHeight: 1.5 }}>
            {distributeToAllSpaces
              ? `This will create drafts in all ${spaceList.length} active Spaces. You cannot undo a send.`
              : `${recipients ? '' : 'This will send to all live channels in the space. '}You cannot undo a send.`}
          </p>

          {conflict && (
            <SendConfirmation
              conflict={conflict}
              onCancel={() => setConflict(null)}
              onConfirm={() => {
                setConflict(null);
                void handleSend([...confirmedRef.current, conflict.volumeAnomaly ? 'volume' : 'duplicate']);
              }}
            />
          )}

          {error && (
            <div
              style={{
                padding: '10px 14px',
                background: 'var(--color-error-light)',
                border: '1px solid #FECACA',
                borderRadius: 8,
                fontSize: 13,
                color: 'var(--color-error)',
                marginBottom: 20,
              }}
            >
              {error}
            </div>
          )}

          {distributeToAllSpaces ? (
            <button
              onClick={() => void handleDistribute()}
              disabled={loading}
              style={{
                width: '100%',
                padding: '13px',
                background: loading ? 'var(--color-border)' : '#C84000',
                color: loading ? 'var(--color-text-disabled)' : '#fff',
                border: 'none',
                borderRadius: 10,
                cursor: loading ? 'not-allowed' : 'pointer',
                fontSize: 14,
                fontWeight: 700,
                transition: 'all 150ms',
                boxShadow: !loading ? '0 2px 10px rgba(200,64,0,0.3)' : 'none',
              }}
            >
              {loading ? 'Distributing…' : `Distribute to all ${spaceList.length} Spaces`}
            </button>
          ) : sendStepFor(chosenSpace) === 'none' ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
              This draft is saved. Someone who can send in this Space needs to send it.
            </p>
          ) : (
            <button
              onClick={() => void handleSendClick()}
              disabled={loading}
              style={{
                width: '100%',
                padding: '13px',
                background: loading ? 'var(--color-border)' : '#C84000',
                color: loading ? 'var(--color-text-disabled)' : '#fff',
                border: 'none',
                borderRadius: 10,
                cursor: loading ? 'not-allowed' : 'pointer',
                fontSize: 14,
                fontWeight: 700,
                letterSpacing: '-0.01em',
                transition: 'all 150ms',
                boxShadow: !loading ? '0 2px 10px rgba(200,64,0,0.3)' : 'none',
              }}
            >
              {sendStepFor(chosenSpace) === 'approval'
                ? loading
                  ? 'Submitting…'
                  : 'Submit for approval'
                : loading
                  ? 'Sending…'
                  : sendAt
                    ? `Schedule send`
                    : 'Send now'}
            </button>
          )}
          {mayChooseApproval(chosenSpace) && (
            <button
              onClick={() => void handleSendClick(true)}
              disabled={loading}
              style={{
                width: '100%',
                marginTop: 8,
                padding: '11px',
                background: 'transparent',
                color: 'var(--color-text)',
                border: '1px solid var(--color-border)',
                borderRadius: 10,
                cursor: loading ? 'not-allowed' : 'pointer',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              Submit for approval instead
            </button>
          )}
        </div>
      )}

      {/* Cost transparency modal */}
      {showCostModal && (
        <CostConfirmModal
          whatsappCount={whatsappChannelCount}
          smsCount={smsChannelCount}
          onConfirm={() => {
            setShowCostModal(false);
            void handleSend();
          }}
          onCancel={() => setShowCostModal(false)}
        />
      )}

      {/* Duplicate warning */}
      {duplicateWarning && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 8999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.5)',
          }}
        >
          <div
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 14,
              padding: '28px 32px',
              maxWidth: 440,
              width: '90%',
              boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
            }}
          >
            <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text)', marginBottom: 10 }}>
              ⚠ This looks like a duplicate
            </h3>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 22, lineHeight: 1.6 }}>
              You sent a very similar message{' '}
              {duplicateWarning.hoursAgo === 0
                ? 'just now'
                : `${duplicateWarning.hoursAgo} hour${duplicateWarning.hoursAgo !== 1 ? 's' : ''} ago`}
              . Sending again will post a second copy to all matching channels.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setDuplicateWarning(null)}
                style={{
                  padding: '8px 20px',
                  borderRadius: 8,
                  border: '1px solid var(--color-border)',
                  background: 'none',
                  color: 'var(--color-text)',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setDuplicateWarning(null);
                  void handleSend();
                }}
                style={{
                  padding: '8px 20px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#C84000',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Yes, send again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
