import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

import { NoChannelNotice } from '../components/NoChannelNotice';

describe('NoChannelNotice', () => {
  it('says a channel is needed first and links to the place to connect one', () => {
    render(<NoChannelNotice />);
    expect(screen.getByText('Connect a channel first so there is somewhere to send.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Connect a channel' }).getAttribute('href')).toBe('/settings/integrations');
    expect(screen.queryByText(/has no channel yet/)).toBeNull();
  });

  it('names the space only when it is given one', () => {
    render(<NoChannelNotice spaceName="Partners team" />);
    expect(screen.getByText('Partners team has no channel yet.')).toBeTruthy();
  });
});

describe('NoChannelNotice for the other cases', () => {
  it('points to the channels the organisation already has when it has some', () => {
    render(<NoChannelNotice channelsElsewhere />);
    expect(screen.getByRole('link', { name: 'Add a channel you already have' }).getAttribute('href')).toBe('/channels');
  });

  it('asks someone who cannot connect a channel to ask an admin, with no link', () => {
    render(<NoChannelNotice canConnect={false} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Ask an organisation admin to do this.')).toBeTruthy();
  });
});
