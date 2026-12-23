import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  improve: vi.fn(),
  setPreviewText: vi.fn(),
  checkMessage: vi.fn(),
  suggestedSendTime: vi.fn(),
}));

vi.mock('../lib/api', () => ({ announcements: h }));

import { ImprovePanel } from '../components/ImprovePanel';
import { CheckMessagePanel } from '../components/CheckMessagePanel';

const variants = [
  { id: 'v1', announcementId: 'a1', platform: 'slack', payload: { title: 'T', text: 'Mine on Slack' } },
  { id: 'v2', announcementId: 'a1', platform: 'telegram', payload: { title: 'T', text: 'Mine on Telegram' } },
];

beforeEach(() => {
  Object.values(h).forEach((f) => f.mockReset());
  h.setPreviewText.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

function panel(platform = 'slack', onUse = vi.fn()) {
  render(
    <ImprovePanel
      announcementId="a1"
      platform={platform}
      platformLabel={platform === 'slack' ? 'Slack' : 'Telegram'}
      variants={variants}
      onUse={onUse}
    />,
  );
  return onUse;
}

describe('Improve ✦', () => {
  it('asks the AI only when the button is pressed, and shows both versions without changing anything', async () => {
    h.improve.mockResolvedValue({ platforms: [{ platform: 'slack', text: 'Improved on Slack' }] });
    const onUse = panel();
    expect(h.improve).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Improve ✦' }));
    expect(await screen.findByText('Improved on Slack')).toBeTruthy();
    expect(screen.getByText('Mine on Slack')).toBeTruthy();
    expect(h.setPreviewText).not.toHaveBeenCalled();
    expect(onUse).not.toHaveBeenCalled();
  });

  it('saves the improved version when chosen, and can go back to the customer version', async () => {
    h.improve.mockResolvedValue({ platforms: [{ platform: 'slack', text: 'Improved on Slack' }] });
    const onUse = panel();
    fireEvent.click(screen.getByRole('button', { name: 'Improve ✦' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Use the improved version' }));
    await waitFor(() => expect(h.setPreviewText).toHaveBeenCalledWith('a1', 'slack', 'Improved on Slack'));
    expect(onUse).toHaveBeenCalledWith('slack', 'Improved on Slack');
    fireEvent.click(await screen.findByRole('button', { name: 'Use my version' }));
    await waitFor(() => expect(h.setPreviewText).toHaveBeenLastCalledWith('a1', 'slack', 'Mine on Slack'));
    expect(onUse).toHaveBeenLastCalledWith('slack', 'Mine on Slack');
  });

  it('says so when a platform has no improved version, and keeps the customer version', async () => {
    h.improve.mockResolvedValue({ platforms: [{ platform: 'slack', text: 'Improved on Slack' }] });
    panel('telegram');
    fireEvent.click(screen.getByRole('button', { name: 'Improve ✦' }));
    expect(await screen.findByText(/no improved version for Telegram/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Use the improved version' })).toBeNull();
  });

  it('shows the reason in plain words when it cannot improve', async () => {
    h.improve.mockRejectedValue(new Error('Not enough AI credits.'));
    panel();
    fireEvent.click(screen.getByRole('button', { name: 'Improve ✦' }));
    expect(await screen.findByText('Not enough AI credits.')).toBeTruthy();
  });
});

describe('Check my message', () => {
  it('makes no AI request until the button is pressed, then shows suggestions and a send time', async () => {
    h.checkMessage.mockResolvedValue({ suggestions: [{ type: 'info', field: 'cta', message: 'Add a deadline.' }] });
    h.suggestedSendTime.mockResolvedValue({
      recommendedLabel: 'Tue 09:00',
      confidence: 'high',
      note: 'Most reply then.',
    });
    render(<CheckMessagePanel announcementId="a1" />);
    expect(h.checkMessage).not.toHaveBeenCalled();
    expect(h.suggestedSendTime).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Check my message' }));
    expect(await screen.findByText(/Add a deadline/)).toBeTruthy();
    expect(screen.getByText(/Tue 09:00/)).toBeTruthy();
  });

  it('shows the reason when the check fails', async () => {
    h.checkMessage.mockRejectedValue(new Error('Not enough AI credits.'));
    h.suggestedSendTime.mockResolvedValue({});
    render(<CheckMessagePanel announcementId="a1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Check my message' }));
    expect(await screen.findByText('Not enough AI credits.')).toBeTruthy();
  });
});
