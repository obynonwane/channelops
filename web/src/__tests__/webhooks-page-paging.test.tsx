import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
const space = vi.hoisted(() => ({ id: 'space-a' }));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ activeSpaceId: space.id, activeSpace: { id: space.id, name: 'Space' } }),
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
    space.id = 'space-a';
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

  it('keeps the webhooks on screen and says so when Show more fails', async () => {
    render(<Page />);
    await screen.findByText('Second hook');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, statusText: 'Bad', json: () => Promise.resolve({ error: 'Down' }) })),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Down')).toBeTruthy();
    expect(screen.getByText('First hook')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy();
  });

  it('lists a webhook once when the next page holds one that was just created', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: { method?: string }) => {
        if (init?.method === 'POST') return json({ webhook: hook('w3', 'Third hook') });
        return url.includes('cursor=c1')
          ? json({ webhooks: [hook('w3', 'Third hook')], nextCursor: null })
          : json({ webhooks: [hook('w1', 'First hook'), hook('w2', 'Second hook')], nextCursor: 'c1' });
      }),
    );
    render(<Page />);
    await screen.findByText('Second hook');
    fireEvent.click(screen.getByRole('button', { name: '+ Add webhook' }));
    fireEvent.change(screen.getByPlaceholderText('My monitoring system'), { target: { value: 'Third hook' } });
    fireEvent.change(screen.getByPlaceholderText('https://your-system.example.com/hooks/channelops'), {
      target: { value: 'https://example.com/h' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create webhook' }));
    await waitFor(() => expect(screen.getAllByText('Third hook')).toHaveLength(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull());
    expect(screen.getAllByText('Third hook')).toHaveLength(1);
  });

  it('ignores a page that arrives after the Space was changed', async () => {
    const { rerender } = render(<Page />);
    await screen.findByText('Second hook');
    let release: (v: unknown) => void = () => {};
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        url.includes('cursor=c1')
          ? new Promise((r) => {
              release = r;
            })
          : json({ webhooks: [hook('b1', 'Beta hook')], nextCursor: null }),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    space.id = 'space-b';
    rerender(<Page />);
    await screen.findByText('Beta hook');
    await act(async () =>
      release({ ok: true, json: () => Promise.resolve({ webhooks: [hook('w3', 'Third hook')], nextCursor: null }) }),
    );
    expect(screen.queryByText('Third hook')).toBeNull();
  });
});
