import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const fetchMock = vi.fn();

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'w1' }) }));
vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));

import DeliveriesPage from '../app/(app)/settings/webhooks/[id]/deliveries/page';

const failed = {
  id: 'd1',
  eventType: 'announcement.sent',
  status: 'failed',
  attemptCount: 3,
  responseStatus: 500,
  responseMs: 20,
  error: 'boom',
  createdAt: '2026-12-01T10:00:00Z',
  deliveredAt: null,
  nextAttemptAt: null,
};

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: () => Promise.resolve({ deliveries: [failed] }) });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('webhook delivery log', () => {
  it('reads the log from the webhooks route', async () => {
    render(<DeliveriesPage />);
    await screen.findByText('boom');
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain('/api/webhooks/w1/deliveries');
  });

  it('resends through the webhooks route', async () => {
    render(<DeliveriesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Resend' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('/api/webhooks/deliveries/d1/resend'))).toBe(true),
    );
  });
});
