import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const { retryDelivery } = vi.hoisted(() => ({ retryDelivery: vi.fn() }));
vi.mock('../lib/api', () => ({ announcements: { retryDelivery } }));

import DeliveryRetryButton from '../components/DeliveryRetryButton';

beforeEach(() => {
  retryDelivery.mockReset();
});
afterEach(cleanup);

describe('DeliveryRetryButton', () => {
  it('retries that one channel and then asks the page to refresh', async () => {
    retryDelivery.mockResolvedValue({ retried: true });
    const onDone = vi.fn();
    render(<DeliveryRetryButton announcementId="a1" channelId="c1" onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(retryDelivery).toHaveBeenCalledWith('a1', 'c1');
  });

  it('is disabled and says it is working while the request runs', async () => {
    let finish: (v: { retried: boolean }) => void = () => undefined;
    retryDelivery.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const onDone = vi.fn();
    render(<DeliveryRetryButton announcementId="a1" channelId="c1" onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    const busy = await screen.findByRole('button', { name: 'Retrying…' });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    finish({ retried: true });
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('shows the reason, in plain words, when the retry is refused', async () => {
    retryDelivery.mockRejectedValue(new Error('Only a failed send can be retried.'));
    const onDone = vi.fn();
    render(<DeliveryRetryButton announcementId="a1" channelId="c1" onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Only a failed send can be retried.')).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Retry' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('waits for the page to refresh, and shows the problem if the refresh fails', async () => {
    retryDelivery.mockResolvedValue({ retried: true });
    const onDone = vi.fn().mockRejectedValue(new Error('Could not load the delivery list.'));
    render(<DeliveryRetryButton announcementId="a1" channelId="c1" onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Could not load the delivery list.')).toBeTruthy();
  });
});
