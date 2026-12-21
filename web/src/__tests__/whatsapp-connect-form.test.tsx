import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const connect = vi.fn();
vi.mock('../lib/api', () => ({
  connectors: { whatsapp: { connect: (...a: unknown[]) => connect(...a) } },
  audiences: { list: vi.fn().mockResolvedValue({ audiences: [] }) },
}));

import WhatsAppConnectForm from '../components/WhatsAppConnectForm';

beforeEach(() => connect.mockReset());

function fill() {
  fireEvent.change(screen.getByLabelText('Phone number ID'), { target: { value: '1234567890' } });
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
      audiences: ['Partners'],
    });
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
