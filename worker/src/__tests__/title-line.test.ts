import { describe, it, expect } from 'vitest';
import { withTitle } from '../lib/title-line.js';

describe('withTitle', () => {
  it.each([
    ['slack', '*T*\n\nbody'],
    ['mattermost', '#### T\n\nbody'],
    ['rocketchat', '**T**\n\nbody'],
    ['google_chat', '*T*\n\nbody'],
    ['google-chat', '*T*\n\nbody'],
    ['teams-text', 'T\n\nbody'],
    ['teams', '**T**\n\nbody'],
  ])('puts the title above the text on %s', (platform, expected) => {
    expect(withTitle(platform, 'T', 'body')).toBe(expected);
  });

  it('leaves the text alone when there is no title or the platform has its own title field', () => {
    expect(withTitle('slack', '', 'body')).toBe('body');
    expect(withTitle('discord', 'T', 'body')).toBe('body');
  });

  it('removes markdown characters that would break the bold', () => {
    expect(withTitle('rocketchat', 'Q1 *final* `x`', 'b')).toBe('**Q1 final x**\n\nb');
  });

  it('removes characters that would break Slack bold', () => {
    expect(withTitle('slack', 'A *b* & c', 'x')).toBe('*A b &amp; c*\n\nx');
  });
});
