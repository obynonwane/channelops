import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const req = vi.fn();
vi.mock('../lib/api', () => ({ req: (...a: unknown[]) => req(...a) }));

import { SlackInstallHelp } from '../app/(app)/settings/integrations/slack-install-help';

const URL_ = 'https://app.example.test/slack-install#abc';
const writeText = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(navigator, { clipboard: { writeText } });
  req.mockImplementation((path: string, init?: RequestInit) => {
    if (path.includes('install-links?')) return Promise.resolve({ links: [] });
    if (path.endsWith('/install-links') && init?.method === 'POST') return Promise.resolve({ url: URL_, id: 'l1' });
    return Promise.resolve({ ok: true });
  });
});

const open = () => fireEvent.click(screen.getByText(/Not a Slack admin/));

describe('SlackInstallHelp', () => {
  it('is collapsed until opened', () => {
    render(<SlackInstallHelp />);
    expect(screen.queryByText('Make link and message')).toBeNull();
    open();
    expect(screen.getByText('Make link and message')).toBeTruthy();
  });

  it('makes a link for the Space and shows a message with the link and a workspace placeholder', async () => {
    render(<SlackInstallHelp spaceId="11111111-1111-4111-8111-111111111111" />);
    open();
    fireEvent.click(screen.getByText('Make link and message'));
    const box = (await screen.findByLabelText(/Message to send/)) as HTMLTextAreaElement;
    expect(box.value).toContain(URL_);
    expect(box.value).toContain('[workspace name]');
    expect(box.value).toContain('once and for 7 days');
    const post = req.mock.calls.find((c) => c[1]?.method === 'POST');
    expect(JSON.parse(post?.[1].body)).toEqual({ spaceId: '11111111-1111-4111-8111-111111111111' });
  });

  it('copies the message', async () => {
    render(<SlackInstallHelp />);
    open();
    fireEvent.click(screen.getByText('Make link and message'));
    await screen.findByLabelText(/Message to send/);
    fireEvent.click(screen.getByText('Copy message'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining(URL_)));
    expect(await screen.findByText('Copied')).toBeTruthy();
  });

  it('shows the server reason when a link cannot be made', async () => {
    req.mockImplementation((path: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? Promise.reject(new Error('You already have 5 links waiting. Cancel one to make a new one.'))
        : Promise.resolve({ links: [] }),
    );
    render(<SlackInstallHelp />);
    open();
    fireEvent.click(screen.getByText('Make link and message'));
    expect((await screen.findByRole('alert')).textContent).toContain('5 links waiting');
  });

  it('lists waiting links and cancels one', async () => {
    req.mockImplementation((path: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') return Promise.resolve({ ok: true });
      return Promise.resolve({
        links: [{ id: 'l9', createdAt: '2026-12-20T10:00:00Z', expiresAt: '2026-12-27T10:00:00Z' }],
      });
    });
    render(<SlackInstallHelp />);
    open();
    fireEvent.click(await screen.findByText('Cancel'));
    await waitFor(() => expect(screen.queryByText('Cancel')).toBeNull());
    expect(req).toHaveBeenCalledWith('/api/connectors/slack/install-links/l9', { method: 'DELETE' });
  });

  it('says Email sent only when the server accepted it', async () => {
    render(<SlackInstallHelp />);
    open();
    fireEvent.change(screen.getByPlaceholderText("Admin's email address"), { target: { value: 'admin@example.com' } });
    fireEvent.click(screen.getByText('Send email'));
    expect(await screen.findByText('Email sent.')).toBeTruthy();
  });

  it('shows the real error, not "sent", when the email fails', async () => {
    req.mockImplementation((path: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? Promise.reject(new Error('Email is not set up on this server.'))
        : Promise.resolve({ links: [] }),
    );
    render(<SlackInstallHelp />);
    open();
    fireEvent.change(screen.getByPlaceholderText("Admin's email address"), { target: { value: 'admin@example.com' } });
    fireEvent.click(screen.getByText('Send email'));
    expect((await screen.findByRole('alert')).textContent).toContain('not set up');
    expect(screen.queryByText('Email sent.')).toBeNull();
  });
});
