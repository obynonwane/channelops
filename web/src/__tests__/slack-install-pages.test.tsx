import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

import SlackInstallPage from '../app/slack-install/page';
import SlackInstallDonePage from '../app/slack-install-done/page';

const assign = vi.fn();
const replaceState = vi.spyOn(window.history, 'replaceState');

function at(hash: string) {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { hash, pathname: '/slack-install', assign },
  });
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe('/slack-install', () => {
  it('sends the secret in a body, clears it from the address, and goes to Slack', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ url: 'https://slack.test/o' }) });
    vi.stubGlobal('fetch', fetchMock);
    at('#abcdefghijklmnopqrstuvwx');
    render(<SlackInstallPage />);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://slack.test/o'));
    expect(replaceState).toHaveBeenCalledWith(null, '', '/slack-install');
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ secret: 'abcdefghijklmnopqrstuvwx' });
    expect(String(fetchMock.mock.calls[0]![0])).not.toContain('abcdefghijklmnopqrstuvwx');
  });

  it('says the link no longer works when the server says expired', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 404, json: () => Promise.resolve({ error: 'expired' }) }),
    );
    at('#abcdefghijklmnopqrstuvwx');
    render(<SlackInstallPage />);
    expect(await screen.findByText('This link no longer works')).toBeTruthy();
  });

  it('says the link no longer works when there is no secret', async () => {
    vi.stubGlobal('fetch', vi.fn());
    at('');
    render(<SlackInstallPage />);
    expect(await screen.findByText('This link no longer works')).toBeTruthy();
  });

  it('says something went wrong on our side when Slack is not set up', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503, json: () => Promise.resolve({}) }));
    at('#abcdefghijklmnopqrstuvwx');
    render(<SlackInstallPage />);
    expect(await screen.findByText('We could not open this link')).toBeTruthy();
  });
});

describe('/slack-install-done', () => {
  const show = async (search: { status?: string; workspace?: string }) =>
    render(await SlackInstallDonePage({ searchParams: Promise.resolve(search) }));

  it('confirms the workspace that was connected', async () => {
    await show({ status: 'done', workspace: 'Acme' });
    expect(screen.getByText('Slack is connected')).toBeTruthy();
    expect(screen.getByText('Acme')).toBeTruthy();
  });

  it('explains an expired link', async () => {
    await show({ status: 'expired' });
    expect(screen.getByText('This link no longer works')).toBeTruthy();
  });

  it('explains a failed install', async () => {
    await show({ status: 'failed' });
    expect(screen.getByText('We could not connect Slack')).toBeTruthy();
  });
});
