import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const conn = vi.hoisted(() => ({ addSlackApp: vi.fn() }));
vi.mock('../lib/connections-api', () => ({
  connectionsApi: conn,
  slackAppInstallUrl: (id: string) => `/install/${id}`,
}));
const api = vi.hoisted(() => ({ slackAppSetup: vi.fn() }));
vi.mock('../lib/bring-slack-app-api', async (orig) => ({
  ...(await orig<typeof import('../lib/bring-slack-app-api')>()),
  bringSlackAppApi: api,
}));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ activeSpaceId: 's1' }) }));

import BringSlackAppFlow from '../components/BringSlackAppFlow';
import SlackSetupCheck from '../components/SlackSetupCheck';
import { SlackAppSetupPanel } from '../components/BringSlackAppSteps';

const setup = (extra: Record<string, unknown> = {}) => ({
  connectionId: 'c1',
  name: 'Acme Bot',
  installed: false,
  teamName: '',
  missingScopes: [],
  scopes: [
    { name: 'chat:write', plain: 'Post your announcements' },
    { name: 'groups:read', plain: 'See the private channels the app is in' },
  ],
  events: [{ name: 'message.channels', plain: 'See replies in channels' }],
  redirectUrl: 'https://api.test/cb',
  eventsUrl: 'https://api.test/events',
  interactionsUrl: 'https://api.test/interactions',
  manifest: { display_information: { name: 'Acme Bot' } },
  ...extra,
});

beforeEach(() => {
  vi.resetAllMocks();
  conn.addSlackApp.mockResolvedValue({ connectionId: 'c1' });
  api.slackAppSetup.mockResolvedValue(setup());
});
afterEach(cleanup);

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));

function fill() {
  type('Name for this app here', 'Acme Bot');
  type('Client ID', '111.222');
  type('Client Secret', 'cs');
  type('Signing Secret', 'ss');
}

describe('BringSlackAppFlow', () => {
  it('stays folded and hides the secrets', () => {
    render(<BringSlackAppFlow onDone={() => {}} />);
    expect(screen.queryByLabelText('Client Secret')).toBeNull();
    press(/Move a Slack app you already use here/);
    expect((screen.getByLabelText('Client Secret') as HTMLInputElement).type).toBe('password');
  });

  it('warns about where replies and button taps will go and needs the tick before saving', () => {
    render(<BringSlackAppFlow onDone={() => {}} />);
    press(/Move a Slack app you already use here/);
    expect(screen.getByText(/replies, removal events and button taps/i)).toBeTruthy();
    fill();
    const save = screen.getByRole('button', { name: 'Save and continue' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/I understand/));
    expect(save.disabled).toBe(false);
    expect(conn.addSlackApp).not.toHaveBeenCalled();
  });

  it('saves the keys then shows the scopes, events, addresses and manifest', async () => {
    render(<BringSlackAppFlow onDone={() => {}} />);
    press(/Move a Slack app you already use here/);
    fill();
    fireEvent.click(screen.getByLabelText(/I understand/));
    press('Save and continue');
    await screen.findByText('chat:write');
    expect(conn.addSlackApp).toHaveBeenCalledWith({
      name: 'Acme Bot',
      clientId: '111.222',
      clientSecret: 'cs',
      signingSecret: 'ss',
    });
    expect(screen.queryByText('Post your announcements')).toBeNull();
    const paths = screen.getAllByRole('list', { name: 'Where to click' });
    expect(paths.length).toBe(6);
    expect(paths[2]?.textContent).toContain('Event Subscriptions');
    expect(paths[2]?.textContent).toContain('Add Bot User Event');
    expect(screen.getByText('message.channels')).toBeTruthy();
    expect((screen.getByLabelText('Redirect URL') as HTMLInputElement).value).toBe('https://api.test/cb');
    expect((screen.getByLabelText('Events Request URL') as HTMLInputElement).value).toBe('https://api.test/events');
    expect((screen.getByLabelText('Interactivity Request URL') as HTMLInputElement).value).toBe(
      'https://api.test/interactions',
    );
    expect((screen.getByLabelText('App manifest') as HTMLTextAreaElement).value).toContain('Acme Bot');
    expect(screen.getByRole('link', { name: 'Install in Slack' }).getAttribute('href')).toBe('/install/c1');
  });

  it('does not save the keys twice when only reading the steps failed', async () => {
    api.slackAppSetup.mockRejectedValueOnce(new Error('Something went wrong. Try again.'));
    render(<BringSlackAppFlow onDone={() => {}} />);
    press(/Move a Slack app you already use here/);
    fill();
    fireEvent.click(screen.getByLabelText(/I understand/));
    press('Save and continue');
    await screen.findByText('Something went wrong. Try again.');
    press('Save and continue');
    await screen.findByText('chat:write');
    expect(conn.addSlackApp).toHaveBeenCalledTimes(1);
    expect(api.slackAppSetup).toHaveBeenCalledTimes(2);
  });

  it('says in plain words when the keys cannot be saved, and stays on step one', async () => {
    conn.addSlackApp.mockRejectedValue(new Error('That Client ID is already in use.'));
    render(<BringSlackAppFlow onDone={() => {}} />);
    press(/Move a Slack app you already use here/);
    fill();
    fireEvent.click(screen.getByLabelText(/I understand/));
    press('Save and continue');
    await screen.findByText('That Client ID is already in use.');
    expect(screen.getByLabelText('Client ID')).toBeTruthy();
  });
});

describe('SlackSetupCheck', () => {
  it('names the workspace and the app when every permission is there', async () => {
    api.slackAppSetup.mockResolvedValue(setup({ installed: true, teamName: 'Acme HQ' }));
    render(<SlackSetupCheck connectionId="c1" />);
    await screen.findByText(/Acme HQ/);
    expect(screen.getByText(/Acme Bot/)).toBeTruthy();
    expect(screen.queryByText(/missing/i)).toBeNull();
  });

  it('names each missing permission and says to add it in Slack and install again', async () => {
    api.slackAppSetup.mockResolvedValue(
      setup({ installed: true, teamName: 'Acme HQ', missingScopes: ['groups:read'] }),
    );
    render(<SlackSetupCheck connectionId="c1" />);
    await screen.findByText('groups:read');
    expect(screen.getByText('See the private channels the app is in')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Install again' }).getAttribute('href')).toBe('/install/c1');
  });

  it('shows nothing for a shared ChannelOps app', async () => {
    api.slackAppSetup.mockRejectedValue(new Error('We could not find that Slack app.'));
    const { container } = render(<SlackSetupCheck connectionId="c2" />);
    await waitFor(() => expect(api.slackAppSetup).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });
});

describe('SlackAppSetupPanel', () => {
  it('brings the steps back for a saved app, with the addresses as they are now', async () => {
    api.slackAppSetup.mockResolvedValue(setup({ redirectUrl: 'https://new.example/cb' }));
    render(<SlackAppSetupPanel connectionId="c1" onClose={() => {}} />);
    await screen.findByText('Keys saved. Now set the app up in Slack.');
    expect(api.slackAppSetup).toHaveBeenCalledWith('c1');
    expect((screen.getByLabelText('Redirect URL') as HTMLInputElement).value).toBe('https://new.example/cb');
  });

  it('says so when the app cannot be found', async () => {
    api.slackAppSetup.mockRejectedValue(new Error('We could not find that Slack app.'));
    render(<SlackAppSetupPanel connectionId="c9" onClose={() => {}} />);
    await screen.findByText('We could not find that Slack app.');
  });
});
