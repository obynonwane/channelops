import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import OwnBotNote from '../components/OwnBotNote';

describe('OwnBotNote', () => {
  it('names the bot and offers Reconnect for an own bot', () => {
    const onReconnect = vi.fn();
    render(<OwnBotNote meta={{ own: true, botName: 'Acme Updates' }} onReconnect={onReconnect} />);
    expect(screen.getByText(/Your bot: Acme Updates/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
    expect(onReconnect).toHaveBeenCalledOnce();
  });

  it('shows nothing for a connection made with the shared bot', () => {
    const { container } = render(<OwnBotNote meta={{}} onReconnect={() => undefined} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows no Reconnect when there is no action for it', () => {
    render(<OwnBotNote meta={{ own: true, botName: 'B' }} onReconnect={undefined} />);
    expect(screen.queryByRole('button', { name: 'Reconnect' })).toBeNull();
  });
});
