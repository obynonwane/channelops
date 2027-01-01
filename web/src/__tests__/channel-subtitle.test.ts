import { describe, it, expect } from 'vitest';
import { channelSubtitle } from '../components/ChannelRow';

describe('channelSubtitle', () => {
  it('names a forum, stage, voice, announcement and media channel under its platform and server', () => {
    expect(channelSubtitle({ platform: 'discord', workspaceName: 'Acme', kind: 'forum' })).toBe(
      'Discord · Forum · Acme',
    );
    expect(channelSubtitle({ platform: 'discord', workspaceName: 'Acme', kind: 'stage' })).toBe(
      'Discord · Stage · Acme',
    );
    expect(channelSubtitle({ platform: 'discord', workspaceName: 'Acme', kind: 'voice' })).toBe(
      'Discord · Voice · Acme',
    );
  });

  it('leaves a plain text channel, and one not synced since the kind was added, as it was', () => {
    expect(channelSubtitle({ platform: 'discord', workspaceName: 'Acme', kind: 'text' })).toBe('Discord · Acme');
    expect(channelSubtitle({ platform: 'discord', workspaceName: 'Acme', kind: null })).toBe('Discord · Acme');
  });

  it('ignores a kind on any other platform', () => {
    expect(channelSubtitle({ platform: 'slack', workspaceName: null, kind: 'forum' })).toBe('Slack');
  });
});
