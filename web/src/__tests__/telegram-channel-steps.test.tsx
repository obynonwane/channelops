import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';

import { TelegramWaitingSteps } from '../app/(app)/settings/integrations/telegram-waiting-steps';

function renderSteps() {
  return render(
    <TelegramWaitingSteps
      botUsername="channelops_bot"
      startgroupLink="https://t.me/channelops_bot?startgroup=abc123"
      startchannelLink="https://t.me/channelops_bot?startchannel&admin=post_messages"
      inviteCode="abc123"
      showHelp={false}
      onCancel={() => {}}
      onRetry={() => {}}
    />,
  );
}

describe('TelegramWaitingSteps for a channel', () => {
  it('offers a link that adds the bot to a channel as an administrator who can post', () => {
    renderSteps();
    const link = screen.getByRole('link', { name: /to a channel/i }) as HTMLAnchorElement;
    expect(link.href).toBe('https://t.me/channelops_bot?startchannel&admin=post_messages');
  });

  it('tells the person to post the /connect line in the channel, because a channel has no start message', () => {
    renderSteps();
    expect(screen.getByText(/Channels, not groups/i)).toBeTruthy();
    expect(screen.getAllByText(/post this message in the channel/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('/connect abc123').length).toBeGreaterThanOrEqual(1);
  });

  it('puts the channel steps in the message for someone else to follow', () => {
    const { container } = renderSteps();
    const message = container.querySelector('pre')?.textContent ?? '';
    expect(message).toContain('https://t.me/channelops_bot?startchannel&admin=post_messages');
    expect(message).toMatch(/channel.*\/connect abc123/is);
  });
});
