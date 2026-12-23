import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const setRepliesForPlatform = vi.fn();
const slackScopes = vi.fn();
const slackReauthUrl = vi.fn();

vi.mock('../lib/api', () => ({
  BASE: 'https://api.example.com',
  channels: {
    setRepliesForPlatform: (...a: unknown[]) => setRepliesForPlatform(...a),
    slackScopes: (...a: unknown[]) => slackScopes(...a),
    slackReauthUrl: (...a: unknown[]) => slackReauthUrl(...a),
  },
}));

import PartnerRepliesSwitch from '../components/PartnerRepliesSwitch';
import PartnerRepliesBulk from '../components/PartnerRepliesBulk';
import PartnerRepliesHelp from '../components/PartnerRepliesHelp';

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('See partner replies switch', () => {
  it('shows its state and asks for the opposite when clicked', () => {
    const onChange = vi.fn();
    render(<PartnerRepliesSwitch on={false} onChange={onChange} />);
    const toggle = screen.getByRole('switch', { name: 'See partner replies' });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('cannot be changed on a send-only channel', () => {
    const onChange = vi.fn();
    render(<PartnerRepliesSwitch on={false} disabled onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch'));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('bulk bar', () => {
  it('needs a platform before it can be used', () => {
    render(<PartnerRepliesBulk platforms={['slack']} spaceId="s1" onDone={vi.fn()} />);
    expect((screen.getByText('Turn on') as HTMLButtonElement).disabled).toBe(true);
  });

  it('turns replies on for one platform in the Space and says how many changed', async () => {
    setRepliesForPlatform.mockResolvedValue({ changed: 3, connectionIds: ['c1'] });
    const onDone = vi.fn();
    render(<PartnerRepliesBulk platforms={['slack', 'telegram']} spaceId="s1" onDone={onDone} />);
    fireEvent.change(screen.getByLabelText('Platform for partner replies'), { target: { value: 'slack' } });
    fireEvent.click(screen.getByText('Turn on'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('for 3'));
    expect(setRepliesForPlatform).toHaveBeenCalledWith({ platform: 'slack', spaceId: 's1', monitor: true });
    expect(onDone).toHaveBeenCalledWith({ platform: 'slack', monitor: true, changed: 3, connectionIds: ['c1'] });
  });

  it('shows the plain reason when it fails', async () => {
    setRepliesForPlatform.mockRejectedValue(new Error('You do not have access to change channels in that Space.'));
    render(<PartnerRepliesBulk platforms={['slack']} spaceId="s1" onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Platform for partner replies'), { target: { value: 'slack' } });
    fireEvent.click(screen.getByText('Turn off'));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('do not have access'));
  });

  it('is hidden when there are no platforms', () => {
    const { container } = render(<PartnerRepliesBulk platforms={[]} spaceId="s1" onDone={vi.fn()} />);
    expect(container.textContent).toBe('');
  });
});

describe('platform help', () => {
  it('Slack: shows the events address, and the re-authorise button only when a permission is missing', async () => {
    slackScopes.mockResolvedValue({ hasMonitoring: false });
    render(<PartnerRepliesHelp platform="slack" connectionIds={['c1']} onClose={vi.fn()} />);
    expect(screen.getByText('https://api.example.com/api/connectors/slack/events')).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/Re-authorize with Slack/)).toBeTruthy());
  });

  it('Slack: says who can re-authorise when the click is refused', async () => {
    slackScopes.mockResolvedValue({ hasMonitoring: false });
    slackReauthUrl.mockRejectedValue(new Error('forbidden'));
    render(<PartnerRepliesHelp platform="slack" connectionIds={['c1']} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByText(/Re-authorize with Slack/));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Org Admin'));
  });

  it('Slack: checks every connection the bulk change touched', async () => {
    slackScopes.mockImplementation((id: string) => Promise.resolve({ hasMonitoring: id !== 'c2' }));
    render(<PartnerRepliesHelp platform="slack" connectionIds={['c1', 'c2']} onClose={vi.fn()} />);
    expect(await screen.findByText(/Re-authorize with Slack/)).toBeTruthy();
    expect(slackScopes).toHaveBeenCalledTimes(2);
  });

  it('Slack: no re-authorise button when the permission is there', async () => {
    slackScopes.mockResolvedValue({ hasMonitoring: true });
    render(<PartnerRepliesHelp platform="slack" connectionIds={['c1']} onClose={vi.fn()} />);
    await waitFor(() => expect(slackScopes).toHaveBeenCalledWith('c1'));
    expect(screen.queryByText(/Re-authorize with Slack/)).toBeNull();
  });

  it('Telegram: explains turning off Group Privacy', () => {
    render(<PartnerRepliesHelp platform="telegram" onClose={vi.fn()} />);
    expect(screen.getByText(/Group Privacy/)).toBeTruthy();
  });

  it('shows nothing for a platform that needs nothing', () => {
    const { container } = render(<PartnerRepliesHelp platform="discord" onClose={vi.fn()} />);
    expect(container.textContent).toBe('');
  });

  it('never uses the words monitor or monitoring', () => {
    slackScopes.mockResolvedValue({ hasMonitoring: false });
    const { container } = render(<PartnerRepliesHelp platform="slack" connectionIds={['c1']} onClose={vi.fn()} />);
    expect(container.textContent?.toLowerCase()).not.toContain('monitor');
  });
});
