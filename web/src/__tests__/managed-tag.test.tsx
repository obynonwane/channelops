import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import BotIdentity from '../components/BotIdentity';
import type { BotConnection } from '../lib/connections-api';

const bot = (over: Partial<BotConnection> = {}): BotConnection => ({
  id: 'b1',
  platform: 'slack',
  name: 'Acme',
  status: 'active',
  shared: false,
  managedByChannelOps: false,
  showNameLine: true,
  channelCount: 0,
  needsAttention: 0,
  look: { displayName: null, description: null, logoUrl: null },
  spaceLooks: 0,
  ...over,
});

afterEach(cleanup);

describe('the tag on a bot or app', () => {
  it('says "Set up by ChannelOps" when the team made it', () => {
    render(<BotIdentity bot={bot({ managedByChannelOps: true })} count="" />);
    expect(screen.getByText('Set up by ChannelOps')).toBeTruthy();
  });

  it('has no tag on one the customer connected themselves', () => {
    render(<BotIdentity bot={bot()} count="" />);
    expect(screen.queryByText('Set up by ChannelOps')).toBeNull();
  });
});
