import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import RecipientSummary from '../components/RecipientSummary';

afterEach(cleanup);

const channels = [
  { id: 'c1', name: 'alpha', platform: 'slack', workspaceName: 'Acme', audiences: [{ id: 'v', name: 'Validators' }] },
  {
    id: 'c2',
    name: 'beta',
    platform: 'telegram',
    workspaceName: null,
    audiences: [
      { id: 'v', name: 'Validators' },
      { id: 'e', name: 'Exchanges' },
    ],
  },
];

describe('RecipientSummary', () => {
  it('names the channels and the audiences chosen', () => {
    render(<RecipientSummary mode="audiences" audienceIds={['v', 'e']} count={2} channels={channels} />);
    expect(screen.getByText('Sending to 2 channels in Validators and Exchanges')).toBeTruthy();
  });

  it('says everyone for the default', () => {
    render(<RecipientSummary mode="all" audienceIds={[]} count={2} channels={channels} />);
    expect(screen.getByText('Sending to all 2 channels in this Space')).toBeTruthy();
  });

  it('says specific channels', () => {
    render(<RecipientSummary mode="channels" audienceIds={[]} count={1} channels={channels.slice(0, 1)} />);
    expect(screen.getByText('Sending to 1 channel you picked')).toBeTruthy();
  });

  it('lists the platform and workspace of each channel on request', () => {
    render(<RecipientSummary mode="all" audienceIds={[]} count={2} channels={channels} />);
    expect(screen.getByText('alpha')).toBeTruthy();
    expect(screen.getByText('Slack · Acme')).toBeTruthy();
    expect(screen.getByText('Telegram')).toBeTruthy();
  });

  it('warns when nobody is chosen', () => {
    render(<RecipientSummary mode="audiences" audienceIds={['v']} count={0} channels={[]} />);
    expect(screen.getByText('No channel is chosen yet.')).toBeTruthy();
  });
});
