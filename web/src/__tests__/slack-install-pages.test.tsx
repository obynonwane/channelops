import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

import SlackInstallPage from '../app/slack-install/page';
import SlackInstallDonePage from '../app/slack-install-done/page';

const assign = vi.fn();
const originalLocation = Object.getOwnPropertyDescriptor(window, 'location')!;
const replaceState = vi.spyOn(window.history, 'replaceState');

function at(hash: string) {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { hash, pathname: '/slack-install', assign },
  });
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(window, 'location', originalLocation);
});

describe('/slack-install', () => {
  it('sends the secret in a body, clears it from the address, and goes to Slack', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ url: 'https://slack.test/o' }) });
    vi.stubGlobal('fetch', fetchMock);
    at('#abcdefghijklmnopqrstuvwx');
    render(<SlackInstallPage />);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://slack.test/o'));
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ secret: 'abcdefghijklmnopqrstuvwx' });
    expect(String(fetchMock.mock.calls[0]![0])).not.toContain('abcdefghijklmnopqrstuvwx');
  });

  it('clears the secret from the address once the server says the link is dead', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 404, json: () => Promise.resolve({ error: 'expired' }) }),
    );
    at('#abcdefghijklmnopqrstuvwx');
    render(<SlackInstallPage />);
    await screen.findByText('This link no longer works');
    expect(replaceState).toHaveBeenCalledWith(null, '', '/slack-install');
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

  it('does not call a live link dead when the server is busy, and keeps the secret for a retry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429, json: () => Promise.resolve({}) }));
    at('#abcdefghijklmnopqrstuvwx');
    render(<SlackInstallPage />);
    expect(await screen.findByText('We could not open this link')).toBeTruthy();
    expect(screen.getByText('Try again')).toBeTruthy();
    expect(replaceState).not.toHaveBeenCalled();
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

  it('shows only a short, plain workspace name', async () => {
    await show({
      status: 'done',
      workspace: 'Acme <b>call +1 555</b> support line that is far too long to be a real workspace name at all',
    });
    expect(document.body.textContent).not.toContain('<b>');
    expect(document.body.textContent).not.toContain('too long to be a real workspace name at all');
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
