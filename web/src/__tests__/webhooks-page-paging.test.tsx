import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ activeSpaceId: 'space-a', activeSpace: { id: 'space-a', name: 'Alpha' } }),
}));

import Page from '../app/(app)/settings/webhooks/page';

const json = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
const hook = (id: string, name: string) => ({
  id,
  name,
  url: 'https://example.com/h',
  events: ['announcement.sent'],
  secret: '...abcd',
  lastTriggeredAt: null,
  createdAt: '2026-01-01T00:00:00Z',
});

describe('webhooks page: a long list', () => {
  const urls: string[] = [];
  beforeEach(() => {
    urls.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url);
        return url.includes('cursor=c1')
          ? json({ webhooks: [hook('w3', 'Third hook')], nextCursor: null })
          : json({ webhooks: [hook('w1', 'First hook'), hook('w2', 'Second hook')], nextCursor: 'c1' });
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows one page and loads the next when asked', async () => {
    render(<Page />);
    expect(await screen.findByText('Second hook')).toBeTruthy();
    expect(screen.queryByText('Third hook')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Third hook')).toBeTruthy();
    expect(screen.getByText('First hook')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull());
    expect(urls[1]).toContain('cursor=c1');
    expect(urls[1]).toContain('spaceId=space-a');
  });
});
