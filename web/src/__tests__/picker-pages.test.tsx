import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const get = vi.fn();
const update = vi.fn();

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  approvalAvailability: {
    get: (...a: unknown[]) => get(...a),
    update: (...a: unknown[]) => update(...a),
    orgMembers: () => Promise.resolve({ members: [] }),
  },
}));

import ApprovalAvailabilityPage from '../app/(app)/settings/approval-availability/page';
import LegalHoldPage from '../app/(app)/settings/legal-hold/page';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
  window.localStorage.clear();
  window.localStorage.setItem('channelops.timeZone', 'Europe/Berlin');
  get.mockReset().mockResolvedValue({
    available: false,
    unavailableUntil: '2026-12-21T14:00:00.000Z',
    backupUser: null,
  });
  update.mockReset().mockResolvedValue({ ok: true });
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: () => Promise.resolve({ data: [] }) });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('approval availability', () => {
  it('shows the saved UTC time on the clock of the chosen zone and saves the same UTC time', async () => {
    render(<ApprovalAvailabilityPage />);
    const picker = await screen.findByRole('button', { name: /^Available again from/ });
    expect(picker.textContent).toContain('15:00');
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({ unavailableUntil: '2026-12-21T14:00:00.000Z', backupUserId: null }),
    );
  });
});

describe('legal hold', () => {
  it('sends the hold dates as UTC times', async () => {
    render(<LegalHoldPage />);
    fireEvent.click(await screen.findByRole('button', { name: '+ New hold' }));
    fireEvent.change(screen.getByPlaceholderText(/Case #2024/), { target: { value: 'Acme case' } });
    fireEvent.click(screen.getByRole('button', { name: /^Hold from/ }));
    fireEvent.click(screen.getAllByRole('button', { name: /December \d+\w*, \d{4}/ })[10]!);
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create hold' }));
    await waitFor(() => {
      const post = fetchMock.mock.calls.find(
        ([, init]) => (init as { method?: string } | undefined)?.method === 'POST',
      );
      const body = JSON.parse((post![1] as { body: string }).body) as { holdFrom: string; holdTo?: string };
      expect(body.holdFrom).toMatch(/^\d{4}-12-\d{2}T0[78]:00:00\.000Z$/);
      expect(body.holdTo).toBeUndefined();
    });
  });
});

describe('every place that sets a date and time', () => {
  it('uses the picker, never a native datetime-local input', () => {
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
          if (name !== '__tests__') walk(path);
        } else if (/\.tsx?$/.test(name) && readFileSync(path, 'utf8').includes('datetime-local')) {
          found.push(path);
        }
      }
    };
    walk(join(__dirname, '..'));
    expect(found).toEqual([]);
  });
});
