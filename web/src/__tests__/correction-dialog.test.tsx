import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import type { DeliveryRow } from '../lib/api';

const send = vi.fn();
vi.mock('../lib/api', () => ({ announcementCorrections: { send: (...a: unknown[]) => send(...a) } }));

import CorrectionDialog from '../components/CorrectionDialog';
import { correctionPlan } from '../lib/correction-plan';

const row = (platform: string, status: DeliveryRow['status'] = 'sent'): DeliveryRow =>
  ({ id: platform + status, channelId: platform, status, channel: { platform } }) as unknown as DeliveryRow;

const delivery = [row('slack'), row('slack'), row('whatsapp'), row('discord', 'failed')];

beforeEach(() => {
  cleanup();
  send.mockReset().mockResolvedValue({});
});

describe('correctionPlan', () => {
  it('labels each delivered platform by method and ignores failed deliveries', () => {
    expect(correctionPlan(delivery, 'both')).toEqual([
      { platform: 'slack', name: 'Slack', label: 'Edited in place', channels: 2 },
      { platform: 'whatsapp', name: 'WhatsApp', label: 'New message', channels: 1 },
    ]);
    expect(correctionPlan(delivery, 'edit').map((r) => r.label)).toEqual(['Edited in place', 'Not sent']);
    expect(correctionPlan(delivery, 'follow_up').map((r) => r.label)).toEqual(['New message', 'New message']);
  });

  it('names the new title per platform when the title changed', () => {
    expect(correctionPlan(delivery, 'both', true).map((r) => r.label)).toEqual([
      'Edited in place, new title',
      'New message, with the new title',
    ]);
    expect(correctionPlan(delivery, 'edit', true).map((r) => r.label)).toEqual([
      'Edited in place, new title',
      'Not sent',
    ]);
  });
});

describe('CorrectionDialog', () => {
  const open = () =>
    render(
      <CorrectionDialog
        announcementId="a1"
        originalTitle="Old title"
        original="Old text"
        delivery={delivery}
        onClose={vi.fn()}
        onSent={vi.fn()}
      />,
    );

  it('opens with the sent text in the editor, with its toolbar, and send disabled until it changes', () => {
    open();
    expect((screen.getByDisplayValue('Old text') as HTMLTextAreaElement).value).toBe('Old text');
    expect(screen.getByTitle('Bold')).toBeTruthy();
    expect((screen.getByText('Send correction') as HTMLButtonElement).disabled).toBe(true);
  });

  it('does not show the generic platform warnings', () => {
    render(
      <CorrectionDialog
        announcementId="a1"
        originalTitle="Old title"
        original="[a](https://b.test)"
        delivery={delivery}
        onClose={vi.fn()}
        onSent={vi.fn()}
      />,
    );
    expect(screen.queryByText(/plain URLs on WhatsApp/)).toBeNull();
  });

  it('shows what will happen per platform and follows the chosen method', () => {
    open();
    expect(screen.getByText('Edited in place')).toBeTruthy();
    expect(screen.getByText('New message')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Only edit the message'));
    expect(screen.getByText('Not sent')).toBeTruthy();
  });

  it('sends the edited text with the chosen method', async () => {
    const onSent = vi.fn();
    render(
      <CorrectionDialog
        announcementId="a1"
        originalTitle="Old title"
        original="Old text"
        delivery={delivery}
        onClose={vi.fn()}
        onSent={onSent}
      />,
    );
    fireEvent.change(screen.getByDisplayValue('Old text'), { target: { value: 'New **text**' } });
    fireEvent.click(screen.getByText('Send correction'));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(send).toHaveBeenCalledWith('a1', { correctedSource: 'New **text**', correctionType: 'both' });
  });

  it('blocks a correction that is too long for a platform it would reach', () => {
    open();
    fireEvent.change(screen.getByDisplayValue('Old text'), { target: { value: 'x'.repeat(1100) } });
    expect(screen.getByText(/too long for WhatsApp/)).toBeTruthy();
    expect((screen.getByText('Send correction') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Only edit the message'));
    expect(screen.queryByText(/too long for/)).toBeNull();
  });

  it('blocks a method that reaches no channel', () => {
    render(
      <CorrectionDialog
        announcementId="a1"
        originalTitle="Old title"
        original="Old"
        delivery={[row('whatsapp')]}
        onClose={vi.fn()}
        onSent={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByDisplayValue('Old'), { target: { value: 'New' } });
    expect((screen.getByText('Send correction') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByLabelText('Only edit the message'));
    expect(screen.getByText(/reaches none of the channels/)).toBeTruthy();
    expect((screen.getByText('Send correction') as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows the error and stays open when sending fails', async () => {
    send.mockRejectedValue(new Error('Too long for Discord'));
    open();
    fireEvent.change(screen.getByDisplayValue('Old text'), { target: { value: 'x' } });
    fireEvent.click(screen.getByText('Send correction'));
    expect(await screen.findByText('Too long for Discord')).toBeTruthy();
  });
  it('shows the title, filled in, above the message', () => {
    open();
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe('Old title');
  });

  it('can send a correction that only changes the title, and says so in the list', async () => {
    open();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: '  Better title ' } });
    expect(screen.getByText('Edited in place, new title')).toBeTruthy();
    expect(screen.getByText('New message, with the new title')).toBeTruthy();
    fireEvent.click(screen.getByText('Send correction'));
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith('a1', {
        correctedSource: 'Old text',
        correctionType: 'both',
        correctedTitle: 'Better title',
      }),
    );
  });

  it('sends no title when it was left alone', async () => {
    open();
    fireEvent.change(screen.getByDisplayValue('Old text'), { target: { value: 'New text' } });
    fireEvent.click(screen.getByText('Send correction'));
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(send.mock.calls[0]![1]).not.toHaveProperty('correctedTitle');
  });

  it('will not send an emptied title, and says what to do', () => {
    open();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: '   ' } });
    fireEvent.change(screen.getByDisplayValue('Old text'), { target: { value: 'New text' } });
    expect(screen.getByText('Enter a title, or leave it as it is.')).toBeTruthy();
    expect(screen.queryByText('Edited in place, new title')).toBeNull();
    expect((screen.getByText('Send correction') as HTMLButtonElement).disabled).toBe(true);
  });

  it('hides the title field when the title has per-partner details, and still corrects the text', async () => {
    render(
      <CorrectionDialog
        announcementId="a1"
        originalTitle="Hello {{name}}"
        original="Old text"
        delivery={delivery}
        onClose={vi.fn()}
        onSent={vi.fn()}
      />,
    );
    expect(screen.queryByLabelText('Title')).toBeNull();
    expect(screen.getByText(/per-partner details/)).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('Old text'), { target: { value: 'New text' } });
    fireEvent.click(screen.getByText('Send correction'));
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(send.mock.calls[0]![1]).not.toHaveProperty('correctedTitle');
  });
  it('lets the text of an announcement with no title be corrected', async () => {
    render(
      <CorrectionDialog
        announcementId="a1"
        originalTitle=""
        original="Old text"
        delivery={delivery}
        onClose={vi.fn()}
        onSent={vi.fn()}
      />,
    );
    expect(screen.queryByText('Enter a title, or leave it as it is.')).toBeNull();
    fireEvent.change(screen.getByDisplayValue('Old text'), { target: { value: 'New text' } });
    fireEvent.click(screen.getByText('Send correction'));
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(send.mock.calls[0]![1]).not.toHaveProperty('correctedTitle');
  });

  it('will not send a new title with per-partner details', () => {
    open();
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Hello {{name}}' } });
    expect(screen.getByText(/cannot contain per-partner details/)).toBeTruthy();
    expect((screen.getByText('Send correction') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText('Edited in place, new title')).toBeNull();
  });
  it('counts the title toward the message limit', () => {
    const long = 'T'.repeat(150);
    render(
      <CorrectionDialog
        announcementId="a1"
        originalTitle={long}
        original="Old text"
        delivery={[row('discord')]}
        onClose={vi.fn()}
        onSent={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByDisplayValue('Old text'), { target: { value: 'x'.repeat(1900) } });
    expect((screen.getByText('Send correction') as HTMLButtonElement).disabled).toBe(true);
  });
});
