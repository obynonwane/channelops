import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import NoticePanel from '../app/(app)/settings/whatsapp-templates/notice-panel';

const onChanged = vi.fn();
const panel = (over: { hasAccountId?: boolean; hasNotice?: boolean } = {}) =>
  render(
    <NoticePanel base="http://api" connectionId="c1" hasAccountId hasNotice={false} onChanged={onChanged} {...over} />,
  );

beforeEach(() => {
  mockFetch.mockReset();
  onChanged.mockReset();
});
afterEach(cleanup);

describe('WhatsApp notice panel', () => {
  it('asks for the Business Account ID first and saves it', async () => {
    mockFetch.mockResolvedValue({ ok: true });
    panel({ hasAccountId: false });
    const save = screen.getByRole('button', { name: 'Save Account ID' });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText('WhatsApp Business Account ID'), { target: { value: '999000111' } });
    fireEvent.click(save);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://api/api/connectors/whatsapp/connections/c1');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({ wabaId: '999000111' });
  });

  it('creates the notice message once the account is known', async () => {
    mockFetch.mockResolvedValue({ ok: true });
    panel();
    fireEvent.click(screen.getByRole('button', { name: 'Create the notice message' }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(mockFetch.mock.calls[0]?.[0]).toBe('http://api/api/whatsapp/c1/templates/notice');
  });

  it('shows the reason when WhatsApp refuses it', async () => {
    mockFetch.mockResolvedValue({ ok: false, json: async () => ({ error: 'WhatsApp did not accept it.' }) });
    panel();
    fireEvent.click(screen.getByRole('button', { name: 'Create the notice message' }));
    expect(await screen.findByText('WhatsApp did not accept it.')).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('says the notice is set up and offers no button once it exists', () => {
    panel({ hasNotice: true });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/notice message is set up/)).toBeTruthy();
  });
});
