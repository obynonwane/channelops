import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { useState } from 'react';
import { DateTimePicker } from '../components/DateTimePicker';

const changes: string[] = [];

function Harness({ start = '', min, clearable }: { start?: string; min?: Date; clearable?: boolean }) {
  const [value, setValue] = useState(start);
  return (
    <DateTimePicker
      label="Send time"
      value={value}
      min={min}
      clearable={clearable}
      onChange={(iso) => {
        changes.push(iso);
        setValue(iso);
      }}
    />
  );
}

const open = () => fireEvent.click(screen.getByRole('button', { name: /^Send time/ }));
const setTime = (t: string) => fireEvent.change(screen.getByLabelText('Time'), { target: { value: t } });
const setZone = (z: string) => fireEvent.change(screen.getByLabelText('Time zone'), { target: { value: z } });
const day = (n: number) => screen.getByRole('button', { name: new RegExp(`December ${n}\\w*, 2026`) });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
  changes.length = 0;
  window.localStorage.clear();
  window.localStorage.setItem('channelops.timeZone', 'Europe/Berlin');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('DateTimePicker', () => {
  it('shows a saved UTC time on the clock of the chosen zone, and the same moment in UTC', () => {
    render(<Harness start="2026-12-21T14:00:00.000Z" />);
    expect(screen.getByRole('button', { name: /^Send time/ }).textContent).toContain('15:00');
    expect(screen.getByText(/Central European Standard Time/).textContent).toMatch(/Same moment in UTC: .*14:00/);
  });

  it('turns a day and time in the zone into an ISO UTC value', () => {
    render(<Harness />);
    open();
    fireEvent.click(day(24));
    expect(changes.at(-1)).toBe('2026-12-24T08:00:00.000Z');
    setTime('18:30');
    expect(changes.at(-1)).toBe('2026-12-24T17:30:00.000Z');
  });

  it('changes only how a saved time is shown when the zone changes, and remembers the zone', () => {
    render(<Harness start="2026-12-21T14:00:00.000Z" />);
    open();
    setZone('Asia/Tokyo');
    expect(changes).toEqual([]);
    expect(window.localStorage.getItem('channelops.timeZone')).toBe('Asia/Tokyo');
    expect(screen.getByRole('button', { name: /^Send time/ }).textContent).toContain('23:00');
    expect(screen.getByText(/Same moment in UTC: .*14:00/)).toBeTruthy();
  });

  it('reads a day and time in the zone chosen before anything is set', () => {
    render(<Harness />);
    open();
    setZone('Asia/Tokyo');
    fireEvent.click(day(24));
    expect(changes.at(-1)).toBe('2026-12-24T00:00:00.000Z');
  });

  it('does not hand over a time that has passed, and says so', () => {
    render(<Harness min={new Date('2026-12-20T10:00:00Z')} />);
    open();
    fireEvent.click(screen.getByRole('button', { name: /December 20\w*, 2026/ }));
    expect(changes).toEqual([]);
    expect(screen.getByRole('alert').textContent).toContain('already passed');
    setTime('18:00');
    expect(changes.at(-1)).toBe('2026-12-20T17:00:00.000Z');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says so when a time does not exist because the clocks go forward', () => {
    window.localStorage.setItem('channelops.timeZone', 'America/New_York');
    render(<Harness start="2026-03-08T12:00:00.000Z" />);
    open();
    setTime('02:30');
    expect(changes.at(-1)).toBe('2026-03-08T07:30:00.000Z');
    expect(screen.getByText(/does not exist/).textContent).toContain('We used 03:30');
  });

  it('flags a time that has passed', () => {
    render(<Harness start="2026-12-21T14:00:00.000Z" min={new Date('2027-01-01T00:00:00Z')} />);
    expect(screen.getByRole('alert').textContent).toContain('already passed');
  });

  it('clears the value when asked', () => {
    render(<Harness start="2026-12-21T14:00:00.000Z" clearable />);
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(changes.at(-1)).toBe('');
    expect(screen.getByRole('button', { name: /^Send time/ }).textContent).toBe('Choose a date and time');
  });

  it('sends nothing until both a day and a time are chosen', () => {
    render(<Harness />);
    open();
    expect(changes).toEqual([]);
  });
});

vi.stubGlobal('scrollTo', vi.fn());
