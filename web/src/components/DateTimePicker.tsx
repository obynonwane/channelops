'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import { allZones, rememberedZone, rememberZone, utcToZoned, zonedToUtc, zoneName } from '../lib/zoned-time';

type Props = {
  /** An ISO UTC time, or empty. */
  value: string;
  onChange: (iso: string) => void;
  label: string;
  /** Earlier days are greyed out, and an earlier time is flagged. */
  min?: Date;
  clearable?: boolean;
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

export function DateTimePicker({ value, onChange, label, min, clearable = false }: Props) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [zone, setZone] = useState('UTC');
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<{ date: string; time: string }>({ date: '', time: '' });
  const [notice, setNotice] = useState('');
  const zones = useRef<string[]>([]);

  useEffect(() => setZone(rememberedZone()), []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const wall = value ? utcToZoned(value, zone) : '';
  const date = wall ? wall.slice(0, 10) : draft.date;
  const time = wall ? wall.slice(11, 16) : draft.time;
  const past = Boolean(value && min && new Date(value) < min);

  function change(next: { date: string; time: string }, nextZone = zone) {
    setDraft(next);
    if (!next.date || !next.time) return;
    const result = zonedToUtc(`${next.date}T${next.time}`, nextZone);
    if (!result) return;
    setNotice(
      result.movedForward
        ? `That time does not exist on that day, because the clocks go forward. We used ${utcToZoned(result.iso, nextZone).slice(11, 16)}.`
        : '',
    );
    onChange(result.iso);
  }

  function pickZone(next: string) {
    rememberZone(next);
    setZone(next);
    change({ date, time }, next);
  }

  if (zones.current.length === 0 && open) zones.current = allZones();

  return (
    <div ref={box} className="relative inline-block" data-testid={`picker-${label}`}>
      <button
        type="button"
        id={id}
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{ ...fieldStyle, minWidth: 240, textAlign: 'left', cursor: 'pointer' }}
      >
        {wall ? fmtWall(wall) : 'Choose a date and time'}
      </button>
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
      {open && (
        <div
          role="dialog"
          aria-label={`${label}: choose a date and time`}
          className="absolute z-30 mt-1 rounded-xl p-3 shadow-lg"
          style={
            {
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              '--rdp-accent-color': 'var(--color-brand)',
              '--rdp-accent-background-color': 'var(--color-brand-light)',
              '--rdp-day-height': '36px',
              '--rdp-day-width': '36px',
              '--rdp-day_button-height': '34px',
              '--rdp-day_button-width': '34px',
            } as React.CSSProperties
          }
        >
          <DayPicker
            mode="single"
            required={false}
            selected={dayOf(date)}
            defaultMonth={dayOf(date)}
            onSelect={(day) => day && change({ date: dayText(day), time: time || TODAY_TIME })}
            disabled={min ? { before: min } : undefined}
          />
          <div className="mt-2 flex flex-col gap-2">
            <label className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              Time
              <input
                type="time"
                value={time}
                onChange={(e) => change({ date: date || dayText(new Date()), time: e.target.value })}
                style={{ ...fieldStyle, display: 'block', marginTop: 2 }}
              />
            </label>
            <label className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              Time zone
              <select
                value={zone}
                onChange={(e) => pickZone(e.target.value)}
                style={{ ...fieldStyle, display: 'block', marginTop: 2, maxWidth: 280 }}
              >
                {(zones.current.includes(zone) ? zones.current : [zone, ...zones.current]).map((z) => (
                  <option key={z} value={z}>
                    {z.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-sm px-3 py-1.5 rounded-lg btn-primary"
              >
                Done
              </button>
              {clearable && value && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft({ date: '', time: '' });
                    setNotice('');
                    onChange('');
                    setOpen(false);
                  }}
                  className="text-sm px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
