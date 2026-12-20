import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import { TelegramWaitingSteps } from '../app/(app)/settings/integrations/telegram-waiting-steps';

const writeText = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(navigator, { clipboard: { writeText } });
});

function renderSteps(over: Partial<Parameters<typeof TelegramWaitingSteps>[0]> = {}) {
  return render(
    <TelegramWaitingSteps
      botUsername="channelops_bot"
      startgroupLink="https://t.me/channelops_bot?startgroup=abc123"
      inviteCode="abc123"
      showHelp={false}
      onCancel={vi.fn()}
      onRetry={vi.fn()}
      {...over}
    />,
  );
}

describe('TelegramWaitingSteps', () => {
  it('shows the /connect line straight away, before any wait', () => {
    renderSteps();
    expect(screen.getByText('/connect abc123')).toBeTruthy();
  });

  it('links to the invite link with the bot name', () => {
    renderSteps();
    const link = screen.getByText(/Add @channelops_bot to a group/) as HTMLAnchorElement;
    expect(link.closest('a')?.getAttribute('href')).toBe('https://t.me/channelops_bot?startgroup=abc123');
  });

  it("warns against adding the bot from Telegram's own add-member screen", () => {
    renderSteps();
    expect(screen.getByText(/Don't add the bot from inside Telegram/)).toBeTruthy();
  });

  it('says what it is waiting for, and does not promise automatic detection in every case', () => {
    renderSteps();
    expect(screen.getByText(/Waiting for the link or the \/connect message/)).toBeTruthy();
    expect(screen.queryByText(/appears automatically/)).toBeNull();
  });

  it('copies the /connect line', async () => {
    renderSteps();
    fireEvent.click(screen.getByText('Copy'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('/connect abc123'));
  });

  it('hides the troubleshooting box until asked, then shows it with Retry', () => {
    const { rerender } = renderSteps();
    expect(screen.queryByText('Still not detected?')).toBeNull();
    rerender(
      <TelegramWaitingSteps
        botUsername="channelops_bot"
        startgroupLink="x"
        inviteCode="abc123"
        showHelp
        onCancel={vi.fn()}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getByText('Still not detected?')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Retry/ })).toBeTruthy();
  });

  it('calls onCancel and onRetry', () => {
    const onCancel = vi.fn();
    const onRetry = vi.fn();
    renderSteps({ showHelp: true, onCancel, onRetry });
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
