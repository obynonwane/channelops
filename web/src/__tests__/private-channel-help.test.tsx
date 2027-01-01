import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PrivateChannelHelp, { PRIVATE_HELP_TITLE } from '../components/PrivateChannelHelp';

describe('PrivateChannelHelp', () => {
  it.each([
    ['discord', 5, /Edit Channel/],
    ['slack', 4, /Integrations tab/],
    ['telegram', 4, /Use option C above/],
  ] as const)('gives a %s user numbered steps for a private channel', (platform, count, text) => {
    const { container } = render(<PrivateChannelHelp platform={platform} />);
    expect(screen.getByText(PRIVATE_HELP_TITLE)).toBeTruthy();
    expect(container.querySelectorAll('ol li')).toHaveLength(count);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('splits Telegram into a private group and a private channel', () => {
    render(<PrivateChannelHelp platform="telegram" />);
    expect(screen.getByText('Private group')).toBeTruthy();
    expect(screen.getByText('Private channel')).toBeTruthy();
  });
});
