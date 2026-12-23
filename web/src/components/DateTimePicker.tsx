'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import { allZones, rememberedZone, rememberZone, utcToZoned, zonedToUtc, zoneName } from '../lib/zoned-time';

type Props = {
  /** An ISO UTC time, or empty. */
  value: string;
  onChange: (iso: string) => void;
  label: string;
  /** Earlier days are greyed out, and an earlier time is flagged. */
  min?: Date | undefined;
  clearable?: boolean | undefined;
  /** When given, the zone is controlled by the parent instead of remembered by the picker. */
  zone?: string | undefined;
  onZone?: ((zone: string) => void) | undefined;
};

const TODAY_TIME = '09:00';

const fieldStyle = {
  padding: '8px 12px',
  border: '1.5px solid var(--color-border)',
  borderRadius: 7,
  fontSize: 13,
  background: 'var(--color-surface)',
  color: 'var(--color-text)',
  fontFamily: 'inherit',
} as const;

function dayOf(wall: string): Date | undefined {
  const [y, m, d] = wall.slice(0, 10).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d) : undefined;
}

function dayText(day: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

function fmtWall(wall: string): string {
  const day = dayOf(wall);
  if (!day) return '';
  return `${day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${wall.slice(11, 16)}`;
}

function fmtUtc(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}, ${d.toISOString().slice(11, 16)}`;
}

const CALENDAR_VARS = {
  '--rdp-accent-color': 'var(--color-brand)',
  '--rdp-accent-background-color': 'var(--color-brand-light)',
  '--rdp-day-height': '36px',
  '--rdp-day-width': '36px',
  '--rdp-day_button-height': '34px',
  '--rdp-day_button-width': '34px',
} as React.CSSProperties;

function useCloseOnOutside(open: boolean, box: React.RefObject<HTMLDivElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onMouse = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onMouse);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onMouse);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, box, close]);
}

type PanelProps = {
  label: string;
  date: string;
  time: string;
  zone: string;
  min: Date | undefined;
  canClear: boolean;
  onDate: (day: Date) => void;
  onTime: (time: string) => void;
  onZone: (zone: string) => void;
  onDone: () => void;
  onClear: () => void;
};

function PickerPanel(p: PanelProps) {
  const selected = dayOf(p.date);
  const [typed, setTyped] = useState<string | null>(null);
  const earliest = p.min ? dayOf(utcToZoned(p.min.toISOString(), p.zone)) : undefined;
  const zones = useMemo(() => allZones(), []);
  const options = zones.includes(p.zone) ? zones : [p.zone, ...zones];
  return (
    <div
      role="dialog"
      aria-label={`${p.label}: choose a date and time`}
      className="absolute z-30 mt-1 rounded-xl p-3 shadow-lg"
      style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
    >
      <DayPicker
        mode="single"
        style={CALENDAR_VARS}
        required={false}
        {...(selected && { selected, defaultMonth: selected })}
        onSelect={(day) => day && p.onDate(day)}
        {...(earliest && { disabled: { before: earliest } })}
      />
      <div className="mt-2 flex flex-col gap-2">
        <label className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
          Time
          <input
            type="time"
            value={typed ?? p.time}
            onChange={(e) => {
              setTyped(e.target.value);
              if (e.target.value) {
                p.onTime(e.target.value);
                setTyped(null);
              }
            }}
            onBlur={() => setTyped(null)}
            style={{ ...fieldStyle, display: 'block', marginTop: 2 }}
          />
        </label>
        <label className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
          Time zone
          <select
            value={p.zone}
            onChange={(e) => p.onZone(e.target.value)}
            style={{ ...fieldStyle, display: 'block', marginTop: 2, maxWidth: 280 }}
          >
            {options.map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <button type="button" onClick={p.onDone} className="text-sm px-3 py-1.5 rounded-lg btn-primary">
            Done
          </button>
          {p.canClear && (
            <button
              type="button"
              onClick={p.onClear}
              className="text-sm px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
            >
              Clear
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Notes({ value, zone, notice, past }: { value: string; zone: string; notice: string; past: boolean }) {
  return (
    <>
      {value && (
        <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>
          {zoneName(zone, new Date(value))}. Same moment in UTC: {fmtUtc(value)}.
        </div>
      )}
      {notice && (
        <div role="status" style={{ fontSize: 12, color: 'var(--color-warning)', marginTop: 2 }}>
          {notice}
        </div>
      )}
      {past && (
        <div role="alert" style={{ fontSize: 12, color: 'var(--color-error)', marginTop: 2 }}>
          That time has already passed. Choose a later time.
        </div>
      )}
    </>
  );
}

function resolve(next: { date: string; time: string }, zone: string, min: Date | undefined) {
  const result = next.date && next.time ? zonedToUtc(`${next.date}T${next.time}`, zone) : null;
  if (!result) return null;
  const notice = result.movedForward
    ? `That time does not exist on that day, because the clocks go forward. We used ${utcToZoned(result.iso, zone).slice(11, 16)}.`
    : '';
  return { iso: result.iso, notice, refused: Boolean(min && new Date(result.iso) < min) };
}

function initialZone(): string {
  return typeof window === 'undefined' ? 'UTC' : rememberedZone();
}

function shown(value: string, zone: string, draft: { date: string; time: string }, min: Date | undefined) {
  const wall = value ? utcToZoned(value, zone) : '';
  return {
    wall,
    date: wall ? wall.slice(0, 10) : draft.date,
    time: wall ? wall.slice(11, 16) : draft.time,
    past: Boolean(value && min && new Date(value) < min),
  };
}

export function DateTimePicker({ value, onChange, label, min, clearable = false, zone: given, onZone }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [ownZone, setZone] = useState(initialZone);
  const zone = given ?? ownZone;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ date: '', time: '' });
  const [notice, setNotice] = useState('');
  const [refused, setRefused] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useCloseOnOutside(open, box, close);

  const { wall, date, time, past } = shown(value, zone, draft, min);

  function change(next: { date: string; time: string }, nextZone = zone) {
    setDraft(next);
    const result = resolve(next, nextZone, min);
    if (!result) return;
    setRefused(result.refused);
    if (result.refused) return;
    setNotice(result.notice);
    onChange(result.iso);
  }

  function clear() {
    setDraft({ date: '', time: '' });
    setNotice('');
    setRefused(false);
    onChange('');
    setOpen(false);
  }

  return (
    <div ref={box} className="relative inline-block">
      <button
        type="button"
        aria-label={`${label}: ${wall ? fmtWall(wall) : 'not set'}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{ ...fieldStyle, minWidth: 240, textAlign: 'left', cursor: 'pointer' }}
      >
        {wall ? fmtWall(wall) : 'Choose a date and time'}
      </button>
      <Notes value={value} zone={zone} notice={notice} past={past || refused} />
      {open && (
        <PickerPanel
          label={label}
          date={date}
          time={time}
          zone={zone}
          min={min}
          canClear={clearable && Boolean(value)}
          onDate={(day) => change({ date: dayText(day), time: time || TODAY_TIME })}
          onTime={(t) => change({ date: date || utcToZoned(new Date().toISOString(), zone).slice(0, 10), time: t })}
          onZone={(z) => {
            rememberZone(z);
            setZone(z);
            onZone?.(z);
            if (!value) change({ date, time }, z);
          }}
          onDone={close}
          onClear={clear}
        />
      )}
    </div>
  );
}
