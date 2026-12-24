import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({ myRequests: vi.fn(), submitRequest: vi.fn(), cancelRequest: vi.fn() }));
vi.mock('../lib/api', () => ({ managedBots: api }));

import AskUs from '../components/AskUs';

const request = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  platform: 'slack',
  status: 'pending',
  botDisplayName: 'Acme Slack',
  botUsername: '',
  notes: '',
  adminNotes: '',
  requestedAt: '2026-12-01',
  fulfilledAt: null,
  ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  api.myRequests.mockResolvedValue({ requests: [] });
});
afterEach(cleanup);

describe('AskUs', () => {
  it("lists only this platform's open and finished requests, with a status each", async () => {
    api.myRequests.mockResolvedValue({
      requests: [
        request(),
        request({ id: 'r2', botDisplayName: 'Acme Ready', status: 'fulfilled', adminNotes: 'Enjoy' }),
        request({ id: 'r3', botDisplayName: 'Old', status: 'cancelled' }),
        request({ id: 'r4', botDisplayName: 'Other platform', platform: 'telegram' }),
      ],
    });
    render(<AskUs platform="slack" />);
    expect(await screen.findByText('Acme Slack')).toBeTruthy();
    expect(screen.getByText('Ready')).toBeTruthy();
    expect(screen.getByText(/Note from our team: Enjoy/)).toBeTruthy();
    expect(screen.queryByText('Old')).toBeNull();
    expect(screen.queryByText('Other platform')).toBeNull();
  });

  it('sends a Slack request with a name only, then closes and reloads', async () => {
    api.submitRequest.mockResolvedValue({ ok: true });
    const onChanged = vi.fn();
    render(<AskUs platform="slack" onChanged={onChanged} />);
    fireEvent.click(await screen.findByText(/Want us to make a Slack app/));
    expect(screen.queryByText(/Username you would like/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Name partners see/), { target: { value: 'Acme Slack' } });
    fireEvent.click(screen.getByText('Send request'));
    await waitFor(() =>
      expect(api.submitRequest).toHaveBeenCalledWith({ platform: 'slack', botDisplayName: 'Acme Slack', notes: '' }),
    );
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.myRequests).toHaveBeenCalledTimes(2);
  });

  it('asks Telegram requests for a username too, without the @', async () => {
    api.submitRequest.mockResolvedValue({ ok: true });
    render(<AskUs platform="telegram" />);
    fireEvent.click(await screen.findByText(/Want us to make a Telegram bot/));
    fireEvent.change(screen.getByLabelText(/Name partners see/), { target: { value: 'Acme Bot' } });
    fireEvent.click(screen.getByText('Send request'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Username you would like/), { target: { value: '@acme_bot' } });
    fireEvent.click(screen.getByText('Send request'));
    await waitFor(() =>
      expect(api.submitRequest).toHaveBeenCalledWith({
        platform: 'telegram',
        botDisplayName: 'Acme Bot',
        botUsername: 'acme_bot',
        notes: '',
      }),
    );
  });

  it('shows the api sentence when sending fails', async () => {
    api.submitRequest.mockRejectedValue(new Error('You already asked for one with this name.'));
    render(<AskUs platform="slack" />);
    fireEvent.click(await screen.findByText(/Want us to make a Slack app/));
    fireEvent.change(screen.getByLabelText(/Name partners see/), { target: { value: 'Acme Slack' } });
    fireEvent.click(screen.getByText('Send request'));
    expect((await screen.findByRole('alert')).textContent).toContain('already asked');
  });

  it('cancels an open request', async () => {
    api.myRequests.mockResolvedValue({ requests: [request()] });
    api.cancelRequest.mockResolvedValue({ ok: true });
    render(<AskUs platform="slack" />);
    fireEvent.click(await screen.findByText('Cancel request'));
    await waitFor(() => expect(api.cancelRequest).toHaveBeenCalledWith('r1'));
  });
});
