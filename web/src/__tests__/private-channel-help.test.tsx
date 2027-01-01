import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PrivateChannelHelp, { PRIVATE_HELP_TITLE } from '../components/PrivateChannelHelp';

describe('PrivateChannelHelp', () => {
  it.each([
    ['discord', /Edit Channel.*Permissions.*View Channel/],
    ['slack', /Integrations, then Add apps/],
    ['telegram', /private channel, first make the bot an admin/],
  ] as const)('tells a %s user how to add a private channel', (platform, text) => {
    render(<PrivateChannelHelp platform={platform} />);
    expect(screen.getByText(PRIVATE_HELP_TITLE)).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
  });
});
