import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ConfirmationsList, { confirmedByText } from '../components/ConfirmationsList';
import { sendSummary } from '../lib/send-summary';

const ack = (
  partnerName: string,
  status: 'pending' | 'acknowledged' | 'opted_out',
  acknowledgedAt: string | null = null,
) => ({
  id: partnerName,
  partnerId: partnerName,
  partnerName,
  status,
  acknowledgedAt,
  platform: 'slack',
});

describe('ConfirmationsList', () => {
  it('shows who confirmed and who is still waiting, with a count', () => {
    render(
      <ConfirmationsList
        acks={[
          ack('Northwind', 'acknowledged', '2026-12-08T10:00:00Z'),
          ack('Contoso', 'pending'),
          ack('Fabrikam', 'pending'),
        ]}
      />,
    );
    expect(screen.getByText('1 of 3 partners have confirmed')).toBeTruthy();
    expect(screen.getByText('Northwind')).toBeTruthy();
    expect(screen.getAllByText('Waiting for confirmation')).toHaveLength(2);
    expect(screen.getAllByText('Confirmed', { exact: false }).length).toBeGreaterThan(0);
  });

  it('shows nothing when no partner was asked to confirm', () => {
    const { container } = render(<ConfirmationsList acks={[]} />);
    expect(container.textContent).toBe('');
  });

  it('says so when everyone has confirmed', () => {
    render(<ConfirmationsList acks={[ack('Northwind', 'acknowledged', '2026-12-08T10:00:00Z')]} />);
    expect(screen.getByText('All 1 partner has confirmed')).toBeTruthy();
  });
});

describe('ConfirmationsList opt-outs', () => {
  it('shows an opted-out partner as such and leaves them out of the count', () => {
    render(
      <ConfirmationsList
        acks={[ack('Northwind', 'acknowledged', '2026-12-08T10:00:00Z'), ack('Contoso', 'opted_out')]}
      />,
    );
    expect(screen.getByText('Opted out')).toBeTruthy();
    expect(screen.getByText('All 1 partner has confirmed')).toBeTruthy();
  });
});

describe('ConfirmationsList names', () => {
  const at = '2027-01-01T10:00:00Z';

  it('names the people who pressed Confirm under the channel', () => {
    render(
      <ConfirmationsList
        acks={[
          {
            ...ack('Open house', 'acknowledged', at),
            confirmedCount: 5,
            confirmedBy: [
              { name: 'Ada', at },
              { name: 'Ben', at },
            ],
          },
        ]}
      />,
    );
    expect(screen.getByText('Confirmed by Ada, Ben and 3 others')).toBeTruthy();
  });

  it('shows no names line for a channel nobody pressed on', () => {
    render(<ConfirmationsList acks={[{ ...ack('Open house', 'pending'), confirmedCount: 0, confirmedBy: [] }]} />);
    expect(screen.queryByText('Confirmed by', { exact: false })).toBeNull();
  });

  it.each([
    [['Ada'], 1, 'Ada'],
    [['Ada', 'Ben'], 2, 'Ada and Ben'],
    [['Ada', 'Ben', 'Cy'], 3, 'Ada, Ben and Cy'],
    [['Ada'], 2, 'Ada and 1 other'],
  ])('writes %j of %i as "%s"', (names, total, text) => {
    expect(confirmedByText(names, total)).toBe(text);
  });
});

describe('sendSummary', () => {
  it('says so when no channel was targeted', () => {
    expect(sendSummary({ sent: 0, failed: 0, total: 0 })).toEqual({
      tone: 'warning',
      text: 'No channels were targeted',
    });
  });
  it('is a success when every channel got it', () => {
    expect(sendSummary({ sent: 4, failed: 0, total: 4 })).toEqual({ tone: 'success', text: 'Sent to all 4 channels' });
  });
  it('is a warning with the real numbers when some failed', () => {
    expect(sendSummary({ sent: 3, failed: 1, total: 4 })).toEqual({ tone: 'warning', text: 'Sent to 3 of 4 channels' });
  });
  it('names the channels that were skipped', () => {
    expect(sendSummary({ sent: 1, failed: 0, total: 2, skipped: 1 })).toEqual({
      tone: 'warning',
      text: 'Sent to 1 of 2 channels, 1 skipped',
    });
  });
  it('is an error when nothing arrived', () => {
    expect(sendSummary({ sent: 0, failed: 2, total: 2 })).toEqual({
      tone: 'error',
      text: 'Not sent to any of the 2 channels',
    });
  });
  it('speaks of one channel in the singular', () => {
    expect(sendSummary({ sent: 1, failed: 0, total: 1 })).toEqual({ tone: 'success', text: 'Sent to 1 channel' });
  });
});
