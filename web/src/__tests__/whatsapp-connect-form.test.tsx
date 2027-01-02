import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const { connect, list } = vi.hoisted(() => ({ connect: vi.fn(), list: vi.fn() }));
vi.mock('../components/AddingToSpace', () => ({ default: () => null }));
vi.mock('../lib/api', () => ({ connectors: { whatsapp: { connect } }, audiences: { list } }));

import WhatsAppConnectForm from '../app/(app)/settings/integrations/whatsapp-connect-form';

beforeEach(() => {
  connect.mockReset();
  list.mockReset();
  list.mockResolvedValue({ audiences: [] });
});
afterEach(cleanup);

function fill() {
  fireEvent.change(screen.getByLabelText('Phone number ID'), { target: { value: '1234567890' } });
  fireEvent.change(screen.getByLabelText('WhatsApp Business Account ID (digits only)'), {
    target: { value: '9990001112' },
  });
  fireEvent.change(screen.getByLabelText('Access token'), { target: { value: 'tok' } });
  fireEvent.change(screen.getByLabelText('WhatsApp phone number'), { target: { value: '+15550001111' } });
}

describe('WhatsAppConnectForm', () => {
  it('sends the fields the api expects, with the audiences', async () => {
    connect.mockResolvedValue({ connectionId: 'c1' });
    const onConnected = vi.fn();
    render(<WhatsAppConnectForm onBack={() => undefined} onConnected={onConnected} />);
    fill();
    fireEvent.change(screen.getByLabelText('Audience'), { target: { value: 'Partners' } });
    fireEvent.keyDown(screen.getByLabelText('Audience'), { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await waitFor(() => expect(onConnected).toHaveBeenCalled());
    expect(connect).toHaveBeenCalledWith({
      phoneNumberId: '1234567890',
      accessToken: 'tok',
      phoneNumber: '+15550001111',
      wabaId: '9990001112',
      env: 'live',
      audiences: ['Partners'],
    });
  });

  it('sends the app secret only when one is given', async () => {
    connect.mockResolvedValue({ connectionId: 'c1' });
    render(<WhatsAppConnectForm onBack={() => undefined} onConnected={() => undefined} />);
    fill();
    fireEvent.change(screen.getByLabelText('App secret (optional, at least 8 characters)'), {
      target: { value: 'shhh-secret-1' },
    });
    fireEvent.click(screen.getByLabelText(/^Test/));
    fireEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await waitFor(() => expect(connect).toHaveBeenCalledWith(expect.objectContaining({ appSecret: 'shhh-secret-1' })));
  });

  it('cannot continue without the Business Account ID', () => {
    render(<WhatsAppConnectForm onBack={() => undefined} onConnected={() => undefined} />);
    fill();
    fireEvent.change(screen.getByLabelText('WhatsApp Business Account ID (digits only)'), { target: { value: '' } });
    fireEvent.click(screen.getByLabelText(/^Test/));
    expect(screen.getByRole('button', { name: 'Next →' })).toBeDisabled();
  });

  it('connects as a test channel with no audience', async () => {
    connect.mockResolvedValue({ connectionId: 'c1' });
    render(<WhatsAppConnectForm onBack={() => undefined} onConnected={() => undefined} />);
    fill();
    fireEvent.click(screen.getByLabelText(/^Test/));
    fireEvent.click(screen.getByRole('button', { name: 'Next →' }));
    await waitFor(() => expect(connect).toHaveBeenCalledWith(expect.objectContaining({ env: 'test', audiences: [] })));
  });

  it('cannot continue until every field and an audience are filled', () => {
    render(<WhatsAppConnectForm onBack={() => undefined} onConnected={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Next →' })).toBeDisabled();
    fill();
    expect(screen.getByRole('button', { name: 'Next →' })).toBeDisabled();
  });

  it('shows the error when connecting fails', async () => {
    connect.mockRejectedValue(new Error('Meta refused the token'));
    render(<WhatsAppConnectForm onBack={() => undefined} onConnected={() => undefined} />);
    fill();
    fireEvent.change(screen.getByLabelText('Audience'), { target: { value: 'Partners' } });
    fireEvent.keyDown(screen.getByLabelText('Audience'), { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Next →' }));
    expect(await screen.findByText('Meta refused the token')).toBeTruthy();
  });
});
