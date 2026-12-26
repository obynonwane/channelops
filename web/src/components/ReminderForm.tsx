'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  announcements as announcementsApi,
  reminders as remindersApi,
  spaces as spacesApi,
  type PickChannel,
  type ReminderConfig,
  type ReminderTarget,
  type Space,
} from '../lib/api';
import { rememberedZone } from '../lib/zoned-time';
import { AttachmentsField, type Attachment } from './AttachmentsField';
import { DateTimePicker } from './DateTimePicker';
import { LivePreviewPanel } from './LivePreviewPanel';
import { MessageEditor } from './MessageEditor';
import { type SendTo } from './SendToPicker';
import { type Via } from './SendThrough';
import WhoGetsThis from './WhoGetsThis';
import FormSection from './FormSection';

const PLATFORMS = ['slack', 'telegram', 'discord'];
const EMPTY_TARGET: SendTo = { mode: 'channels', audienceIds: [], channelIds: [] };

type Fields = {
  spaceId: string;
  title: string;
  message: string;
  intervalHours: number;
  maxSends: number;
  deadlineAt: string;
  timeZone: string;
  attachments: Attachment[];
  target: SendTo;
  via: Via;
};

export type ExistingReminder = { reminder: ReminderConfig; targets: ReminderTarget[] };

const input: CSSProperties = {
  width: '100%',
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid var(--color-border)',
  background: 'var(--color-surface)',
  fontSize: 14,
  color: 'var(--color-text)',
};
const heading: CSSProperties = {
  display: 'block',
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: '0.07em',
  textTransform: 'uppercase',
  color: 'var(--color-text-secondary)',
  marginBottom: 6,
};
const hint: CSSProperties = { margin: '6px 0 0', fontSize: 12, color: 'var(--color-text-muted)', lineHeight: 1.5 };

function fileNameOf(url: string): string {
  const last = (url.split('?')[0] ?? url).split('/').pop() ?? url;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

function initialFields(existing: ExistingReminder | undefined): Fields {
  if (!existing) {
    return {
      spaceId: '',
      title: '',
      message: '',
      intervalHours: 24,
      maxSends: 10,
      deadlineAt: '',
      timeZone: rememberedZone(),
      attachments: [],
      target: EMPTY_TARGET,
      via: {},
    };
  }
  const { reminder, targets } = existing;
  return {
    spaceId: reminder.spaceId,
    title: reminder.title,
    message: reminder.message,
    intervalHours: reminder.intervalHours,
    maxSends: reminder.maxSends,
    deadlineAt: reminder.deadlineAt ?? '',
    timeZone: reminder.timeZone,
    attachments: reminder.attachmentUrls.map((url) => ({ url, name: fileNameOf(url), size: 0, type: '' })),
    target: { mode: 'channels', audienceIds: [], channelIds: targets.map((t) => t.channelId) },
    via: reminder.viaConnections ?? {},
  };
}

function canSave(f: Fields) {
  const chosen = f.target.audienceIds.length + f.target.channelIds.length;
  const filled = f.title.trim() !== '' && f.message.trim() !== '' && chosen > 0;
  return filled && f.intervalHours >= 1 && f.intervalHours <= 720 && f.maxSends >= 1 && f.maxSends <= 100;
}

function recipientsOf(target: SendTo) {
  return target.mode === 'audiences'
    ? { audienceIds: target.audienceIds, channelIds: [] }
    : { channelIds: target.channelIds, audienceIds: [] };
}

function useSpaces(
  announcementId: string,
  set: (patch: Partial<Fields>) => void,
  fill: (spaceId: string) => void,
  fixed: boolean,
) {
  const [spaceList, setSpaceList] = useState<Space[]>([]);
  const [channelList, setChannelList] = useState<PickChannel[] | null>(null);

  useEffect(() => {
    if (fixed) return;
    spacesApi
      .list()
      .then((r) => {
        setSpaceList(r.spaces);
        const first = r.spaces[0];
        if (first) fill(first.id);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the Spaces are read once when the form opens
  }, []);

  useEffect(() => {
    if (!announcementId) return;
    announcementsApi
      .get(announcementId)
      .then((r) => set({ spaceId: r.announcement.spaceId }))
      .catch(() => {});
    announcementsApi
      .recipients(announcementId)
      .then((r) => setChannelList(r.channels))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once per announcement
  }, [announcementId]);

  return { spaceList, channelList };
}

function Labelled({ label, children, note }: { label: string; children: React.ReactNode; note?: string }) {
  return (
    <div style={{ marginBottom: 22 }}>
      <label style={heading}>{label}</label>
      {children}
      {note && <p style={hint}>{note}</p>}
    </div>
  );
}

function WithUnit({ unit, children }: { unit: string; children: React.ReactNode }) {
  return (
    <div style={{ position: 'relative' }}>
      {children}
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          right: 14,
          top: '50%',
          transform: 'translateY(-50%)',
          fontSize: 13,
          color: 'var(--color-text-muted)',
          pointerEvents: 'none',
        }}
      >
        {unit}
      </span>
    </div>
  );
}

function Cadence({ f, set }: { f: Fields; set: (patch: Partial<Fields>) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
      <Labelled label="Remind every" note="Until the deadline, or until everyone has confirmed.">
        <WithUnit unit="hours">
          <input
            type="number"
            aria-label="Remind every, in hours"
            min={1}
            max={720}
            value={f.intervalHours}
            onChange={(e) => set({ intervalHours: Number(e.target.value) })}
            style={{ ...input, paddingRight: 92 }}
          />
        </WithUnit>
      </Labelled>
      <Labelled
        label="Stop reminding a person after"
        note="Default 10, most 100. This stops a person from being reminded for ever."
      >
        <WithUnit unit="reminders">
          <input
            type="number"
            aria-label="Stop reminding a person after this many reminders"
            min={1}
            max={100}
            value={f.maxSends}
            onChange={(e) => set({ maxSends: Number(e.target.value) })}
            style={{ ...input, paddingRight: 92 }}
          />
        </WithUnit>
      </Labelled>
    </div>
  );
}

function Deadline({ f, set }: { f: Fields; set: (patch: Partial<Fields>) => void }) {
  return (
    <Labelled label="Deadline (optional)" note="Reminders stop at the deadline. Pick the time zone it is in.">
      <DateTimePicker
        label="Reminder deadline"
        value={f.deadlineAt}
        onChange={(deadlineAt) => set({ deadlineAt })}
        zone={f.timeZone}
        onZone={(timeZone) => set({ timeZone })}
        min={new Date()}
        clearable
      />
    </Labelled>
  );
}

function Recipients({
  f,
  set,
  announcementId,
  channelList,
  existing,
}: {
  f: Fields;
  set: (patch: Partial<Fields>) => void;
  announcementId: string;
  channelList: PickChannel[] | null;
  existing: ExistingReminder | undefined;
}) {
  const known = existing?.targets.map((t) => ({ id: t.channelId, name: t.channel.name, platform: t.channel.platform }));
  const onChange = (target: SendTo) => set({ target });
  return (
    <FormSection title="Who gets this reminder">
      {(announcementId ? channelList : f.spaceId) && (
        <WhoGetsThis
          bare
          allowEveryone={false}
          value={f.target}
          onChange={onChange}
          via={f.via}
          onViaChange={(via) => set({ via })}
          {...(announcementId
            ? { channels: channelList ?? [] }
            : { spaceId: f.spaceId, ...(known && { knownChannels: known }) })}
        />
      )}
      <p style={{ ...hint, marginTop: 12 }}>
        Reminders go to Slack, Telegram and Discord channels. Other platforms are not supported for reminders yet.
      </p>
    </FormSection>
  );
}

const sameInstant = (a: string | null, b: string | null) =>
  (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null);

function recipientsChanged(target: SendTo, targets: ReminderTarget[]) {
  if (target.mode === 'audiences') return true;
  const before = new Set(targets.map((t) => t.channelId));
  return target.channelIds.length !== before.size || target.channelIds.some((id) => !before.has(id));
}

const sameVia = (a: Via, b: Via) => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};

function changedFields(f: Fields, existing: ExistingReminder, deadline: string | null) {
  const { reminder, targets } = existing;
  const urls = f.attachments.map((a) => a.url);
  const changes: [boolean, Record<string, unknown>][] = [
    [f.title !== reminder.title, { title: f.title }],
    [f.message !== reminder.message, { message: f.message }],
    [f.intervalHours !== reminder.intervalHours, { intervalHours: f.intervalHours }],
    [f.maxSends !== reminder.maxSends, { maxSends: f.maxSends }],
    [f.timeZone !== reminder.timeZone, { timeZone: f.timeZone }],
    [urls.join('\n') !== reminder.attachmentUrls.join('\n'), { attachmentUrls: urls }],
    [!sameInstant(deadline, reminder.deadlineAt), { deadlineAt: deadline }],
    [recipientsChanged(f.target, targets), recipientsOf(f.target)],
    [!sameVia(f.via, reminder.viaConnections ?? {}), { viaConnections: f.via }],
  ];
  return Object.assign({}, ...changes.filter(([changed]) => changed).map(([, patch]) => patch));
}

type Status = { setLoading: (loading: boolean) => void; setError: (message: string) => void };

async function saveReminder(
  f: Fields,
  existing: ExistingReminder | undefined,
  announcementId: string,
  go: (path: string) => void,
  status: Status,
) {
  status.setLoading(true);
  status.setError('');
  const common = {
    title: f.title,
    message: f.message,
    intervalHours: f.intervalHours,
    maxSends: f.maxSends,
    timeZone: f.timeZone,
    attachmentUrls: f.attachments.map((a) => a.url),
  };
  const deadline = f.deadlineAt ? new Date(f.deadlineAt).toISOString() : null;
  try {
    if (existing) {
      await remindersApi.update(existing.reminder.id, changedFields(f, existing, deadline));
      go(`/reminders/${existing.reminder.id}`);
    } else {
      const { reminder } = await remindersApi.create({
        ...common,
        spaceId: f.spaceId,
        ...(deadline && { deadlineAt: deadline }),
        ...(announcementId && { announcementId }),
        ...(Object.keys(f.via).length > 0 && { viaConnections: f.via }),
        ...(f.target.mode === 'audiences'
          ? { audienceIds: f.target.audienceIds }
          : { channelIds: f.target.channelIds }),
      });
      go(`/reminders/${reminder.id}`);
    }
  } catch (err) {
    status.setError(err instanceof Error ? err.message : 'We could not save the reminder.');
  } finally {
    status.setLoading(false);
  }
}

const TEXTS = {
  edit: { title: 'Edit reminder', back: 'Back to the reminder', busy: 'Saving…', save: 'Save changes' },
  create: { title: 'New reminder', back: 'Reminders', busy: 'Creating…', save: 'Create reminder' },
};

function FormHeader({ existing }: { existing: ExistingReminder | undefined }) {
  const router = useRouter();
  const texts = existing ? TEXTS.edit : TEXTS.create;
  return (
    <>
      <button
        type="button"
        onClick={() => router.push(existing ? `/reminders/${existing.reminder.id}` : '/reminders')}
        className="text-slate-500 text-sm hover:text-slate-900 transition-colors mb-6"
      >
        ← {texts.back}
      </button>
      <h1 style={{ fontSize: 26, fontWeight: 700, margin: '0 0 6px' }}>{texts.title}</h1>
      <p style={{ ...hint, margin: '0 0 28px', fontSize: 13 }}>
        A reminder asks people to confirm they have done something. It repeats until they confirm, the deadline passes,
        or you stop it.
        {existing && ' A change applies from the next reminder. Nothing is sent when you save.'}
      </p>
    </>
  );
}

function SpaceSelect({ f, set, spaces }: { f: Fields; set: (patch: Partial<Fields>) => void; spaces: Space[] }) {
  if (spaces.length < 2) return null;
  return (
    <Labelled label="Space">
      <select value={f.spaceId} onChange={(e) => set({ spaceId: e.target.value, target: EMPTY_TARGET })} style={input}>
        {spaces.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </Labelled>
  );
}

function SaveBar({
  texts,
  ready,
  loading,
  error,
  onSave,
}: {
  texts: (typeof TEXTS)['edit'];
  ready: boolean;
  loading: boolean;
  error: string;
  onSave: () => void;
}) {
  return (
    <>
      {error && (
        <p
          style={{
            color: 'var(--color-error)',
            background: 'var(--color-error-light)',
            padding: '8px 14px',
            borderRadius: 8,
            fontSize: 13,
          }}
        >
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={onSave}
        disabled={!ready}
        className="primary-btn px-6 py-3 rounded-lg font-semibold text-white disabled:opacity-50"
      >
        {loading ? texts.busy : texts.save}
      </button>
    </>
  );
}

export function ReminderForm({ existing }: { existing?: ExistingReminder }) {
  const router = useRouter();
  const fromLink = useSearchParams().get('announcementId');
  const announcementId = existing?.reminder.announcementId ?? fromLink ?? '';
  const [f, setF] = useState<Fields>(() => initialFields(existing));
  const set = (patch: Partial<Fields>) => setF((prev) => ({ ...prev, ...patch }));
  const fill = (spaceId: string) => setF((prev) => ({ ...prev, spaceId: prev.spaceId || spaceId }));
  const { spaceList, channelList } = useSpaces(announcementId, set, fill, Boolean(existing));
  const [preview, setPreview] = useState({ platform: 'slack', width: 340 });
  const [saving, setSaving] = useState({ loading: false, error: '' });

  const ready = !saving.loading && canSave(f);
  const save = () =>
    saveReminder(f, existing, announcementId, router.push, {
      setLoading: (loading) => setSaving((p) => ({ ...p, loading })),
      setError: (error) => setSaving((p) => ({ ...p, error })),
    });
  const chooseSpace = existing || announcementId ? [] : spaceList;

  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', minHeight: '100%' }}>
      <div style={{ flex: 1, minWidth: 0, maxWidth: 820, padding: '32px 32px 56px', boxSizing: 'border-box' }}>
        <FormHeader existing={existing} />
        <FormSection title="The reminder">
          <SpaceSelect f={f} set={set} spaces={chooseSpace} />

          <Labelled label="Title">
            <input
              type="text"
              value={f.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="Action required: confirm receipt"
              style={input}
            />
          </Labelled>

          <MessageEditor
            source={f.message}
            setSource={(message) => set({ message })}
            platforms={PLATFORMS}
            label="Reminder message"
            rows={12}
            placeholder="Please confirm you have completed the required action."
          />
          <div style={{ height: 22 }} />
          <AttachmentsField value={f.attachments} onChange={(attachments) => set({ attachments })} />
        </FormSection>

        <FormSection title="When">
          <Cadence f={f} set={set} />
          <Deadline f={f} set={set} />
        </FormSection>

        <Recipients f={f} set={set} announcementId={announcementId} channelList={channelList} existing={existing} />
        <SaveBar
          texts={existing ? TEXTS.edit : TEXTS.create}
          ready={ready}
          loading={saving.loading}
          error={saving.error}
          onSave={() => void save()}
        />
      </div>
      <LivePreviewPanel
        platforms={PLATFORMS}
        platform={preview.platform}
        onPlatform={(platform) => setPreview((p) => ({ ...p, platform }))}
        loading={false}
        source={f.message}
        width={preview.width}
        onWidth={(width) => setPreview((p) => ({ ...p, width }))}
        top={0}
      />
    </div>
  );
}
