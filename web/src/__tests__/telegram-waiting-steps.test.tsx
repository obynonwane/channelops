import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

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

  it('gives a message for the group admin with the link and the /connect line, and copies it', async () => {
    renderSteps();
    expect(screen.getByText(/Not the admin of the group\?/)).toBeTruthy();
    fireEvent.click(screen.getByText('Copy message'));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const sent = String(writeText.mock.calls[0]?.[0]);
    expect(sent).toContain('https://t.me/channelops_bot?startgroup=abc123');
    expect(sent).toContain('/connect abc123');
    expect(sent).toContain('admin');
    expect(sent).toMatch(/phone or a computer/);
    expect(sent).toMatch(/Add Admin/);
    await waitFor(() => expect(screen.getByText('Message copied')).toBeTruthy());
    expect(screen.getByText('Copy')).toBeTruthy();
    fireEvent.click(screen.getByText('Copy'));
    await waitFor(() => expect(screen.getByText('Copied')).toBeTruthy());
    expect(screen.getByText('Copy message')).toBeTruthy();
  });

  it('leaves the bot name out of the admin message when it is not known', async () => {
    renderSteps({ botUsername: '' });
    fireEvent.click(screen.getByText('Copy message'));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const sent = String(writeText.mock.calls[0]?.[0]);
    expect(sent).not.toContain('(@');
    expect(sent).toMatch(/Administrators/);
    expect(sent.match(/\[group name\]/g)).toHaveLength(2);
    expect(sent).not.toContain('broadcast');
  });

  it('does not tie the steps to a phone', () => {
    renderSteps();
    expect(screen.getByText('Pick one of these:')).toBeTruthy();
    expect(screen.getByText(/They do the steps in their own Telegram/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/on your phone|on their phone/);
  });

  it('says who can add the bot and who can make it an admin', () => {
    renderSteps();
    expect(screen.getByText(/Anyone who is allowed to add members/)).toBeTruthy();
    expect(screen.getByText(/Only a group admin can make the bot an/)).toBeTruthy();
  });

  it('tells a non-admin to ask an admin when the group is not detected', () => {
    renderSteps({ showHelp: true });
    expect(screen.getByText(/ask one if you are not an admin/)).toBeTruthy();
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

  it('warns that Retry makes the code already sent stop working', () => {
    renderSteps({ showHelp: true });
    expect(screen.getByText(/one you already sent stops working/)).toBeTruthy();
  });

  it('says the code lasts 24 hours, not that it works once', () => {
    renderSteps({ showHelp: true });
    expect(screen.getByText(/lasts 24 hours/)).toBeTruthy();
    expect(screen.queryByText(/works once/)).toBeNull();
  });

  it('does not raise an error when the browser has no clipboard', () => {
    Object.assign(navigator, { clipboard: undefined });
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => {
      errors.push(e.error);
      e.preventDefault();
    };
    window.addEventListener('error', onError);
    renderSteps();
    fireEvent.click(screen.getByText('Copy'));
    window.removeEventListener('error', onError);
    expect(errors).toEqual([]);
    expect(screen.queryByText('Copied')).toBeNull();
  });

  describe('Copied label', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('goes back to Copy after a moment, so a second copy shows feedback', async () => {
      renderSteps();
      fireEvent.click(screen.getByText('Copy'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(screen.getByText('Copied')).toBeTruthy();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });
      expect(screen.getByText('Copy')).toBeTruthy();
    });
  });
});
