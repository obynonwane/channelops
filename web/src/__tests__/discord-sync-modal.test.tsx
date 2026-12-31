import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../components/AddingToSpace', () => ({ default: () => null }));
vi.mock('../lib/api', () => ({
  audiences: { list: vi.fn().mockResolvedValue({ audiences: [] }) },
}));

import DiscordSyncModal from '../components/DiscordSyncModal';

describe('DiscordSyncModal', () => {
  it('cannot sync until an audience is picked, then sends the names', () => {
    const onSync = vi.fn();
    render(<DiscordSyncModal onSync={onSync} onClose={() => undefined} />);
    const button = screen.getByRole('button', { name: 'Sync channels' });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Audience'), { target: { value: 'Partners' } });
    fireEvent.keyDown(screen.getByLabelText('Audience'), { key: 'Enter' });
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    expect(onSync).toHaveBeenCalledWith(['Partners'], 'live');
  });

  it('can sync as a test channel with no audience', () => {
    const onSync = vi.fn();
    render(<DiscordSyncModal onSync={onSync} onClose={() => undefined} />);
    fireEvent.click(screen.getByLabelText(/^Test/));
    const button = screen.getByRole('button', { name: 'Sync channels' });
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    expect(onSync).toHaveBeenCalledWith([], 'test');
  });

  it('draws the sync button with the shared primary style, not the pale accent colour', () => {
    render(<DiscordSyncModal onSync={() => undefined} onClose={() => undefined} />);
    const button = screen.getByRole('button', { name: 'Sync channels' });
    expect(button).toHaveClass('btn', 'btn-primary');
    expect(button.getAttribute('style') ?? '').not.toContain('--accent');
  });

  it('closes on Cancel', () => {
    const onClose = vi.fn();
    render(<DiscordSyncModal onSync={() => undefined} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalled();
  });
});
