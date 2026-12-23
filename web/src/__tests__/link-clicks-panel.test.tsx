import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

const linkStats = vi.fn();
vi.mock('../lib/api', () => ({ announcements: { linkStats: (...a: unknown[]) => linkStats(...a) } }));

import LinkClicksPanel from '../components/LinkClicksPanel';

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('LinkClicksPanel', () => {
  it('adds up clicks for the same link across channels, most clicked first', async () => {
    linkStats.mockResolvedValue({
      links: [
        { id: '1', originalUrl: 'https://a.example.com', clickCount: 2, lastClickedAt: '2026-12-01T10:00:00Z' },
        { id: '2', originalUrl: 'https://a.example.com', clickCount: 3, lastClickedAt: null },
        { id: '3', originalUrl: 'https://b.example.com', clickCount: 1, lastClickedAt: null },
      ],
    });
    render(<LinkClicksPanel announcementId="ann-1" />);
    await waitFor(() => expect(screen.getByText('Link clicks')).toBeTruthy());
    expect(linkStats).toHaveBeenCalledWith('ann-1');
    const items = screen.getAllByRole('listitem').map((li) => li.textContent ?? '');
    expect(items[0]).toContain('https://a.example.com');
    expect(items[0]).toContain('5 clicks');
    expect(items[1]).toContain('1 click');
    expect(items[1]).not.toContain('1 clicks');
  });

  it('shows nothing when the message had no links', async () => {
    linkStats.mockResolvedValue({ links: [] });
    const { container } = render(<LinkClicksPanel announcementId="ann-1" />);
    await waitFor(() => expect(linkStats).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('shows nothing when the read fails', async () => {
    linkStats.mockRejectedValue(new Error('x'));
    const { container } = render(<LinkClicksPanel announcementId="ann-1" />);
    await waitFor(() => expect(linkStats).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });
});
