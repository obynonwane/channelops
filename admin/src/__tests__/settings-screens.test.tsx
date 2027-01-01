import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { adminFetch } = vi.hoisted(() => ({ adminFetch: vi.fn() }));
vi.mock('@/lib/admin-fetch', () => ({ adminFetch, isSuperAdmin: () => true }));

import CreditSettingsPage from '../app/credit-settings/page';
import DeliverabilitySettingsPage from '../app/deliverability-settings/page';
import EmailProvidersPage from '../app/email-providers/page';
import PaymentProvidersPage from '../app/payment-providers/page';
import SystemSettingsPage from '../app/system-settings/page';

const CREDITS = {
  billing: {
    seatPriceCents: 1000,
    annualDiscountMonths: 2,
    paymentGraceDays: 14,
    paymentRetryDays: [1, 3],
    alertLevels: [80, 100],
    creditsEnforced: false,
  },
  creditTypes: [{ creditType: 'sms', allowancePerSeatMonthly: 5 }],
  rates: [],
  packs: [],
};

const LIMITS = {
  startPerDay: 200,
  growthFactor: 2,
  maxPerDay: 50000,
  softBounceCount: 3,
  softBounceDays: 7,
  warnBounceRate: 2,
  warnComplaintRate: 0.1,
  pauseBounceRate: 5,
  pauseComplaintRate: 0.3,
  minSends: 100,
  autoPause: true,
  recipients: ['a@example.test', 'b@example.test'],
  orgLimits: [],
};

beforeEach(() => adminFetch.mockReset());

describe('settings screens', () => {
  it('says what is missing when no rate or pack exists, and a reason is one line', async () => {
    adminFetch.mockResolvedValue(CREDITS);
    render(<CreditSettingsPage />);
    expect(await screen.findByText('No rate is set yet')).toBeInTheDocument();
    expect(screen.getByText('No pack yet')).toBeInTheDocument();
    expect(screen.getAllByLabelText(/Reason|Why are you/)[0]!.tagName).toBe('INPUT');
  });

  it('saves the billing values with the typed reason', async () => {
    adminFetch.mockResolvedValue(CREDITS);
    render(<CreditSettingsPage />);
    await screen.findByText('Price and billing');
    const reasons = screen.getAllByLabelText(/Reason|Why are you/);
    await userEvent.type(reasons[0]!, 'New price');
    await userEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]!);
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        '/admin/credit-settings/billing',
        expect.objectContaining({ method: 'PUT', body: expect.stringContaining('"reason":"New price"') }),
      ),
    );
  });

  it('shows alert recipients one per line in a text area', async () => {
    adminFetch.mockResolvedValue(LIMITS);
    render(<DeliverabilitySettingsPage />);
    const box = (await screen.findByLabelText(/Staff emailed on an alert/)) as HTMLTextAreaElement;
    expect(box.tagName).toBe('TEXTAREA');
    expect(box.value).toBe('a@example.test\nb@example.test');
    expect(screen.getByText('No organisation has its own limit')).toBeInTheDocument();
  });

  it('explains an empty provider list', async () => {
    adminFetch.mockResolvedValue({ providers: [] });
    render(<EmailProvidersPage />);
    expect(await screen.findByText('No email provider is set up')).toBeInTheDocument();
    render(<PaymentProvidersPage />);
    expect(await screen.findByText('No payment provider is set up')).toBeInTheDocument();
  });

  it('edits one system setting and sends the new value', async () => {
    adminFetch.mockResolvedValue({
      settings: [
        { key: 'ai_format_model', value: 'model-a', description: '', updatedBy: null, updatedAt: '2027-01-01' },
      ],
    });
    render(<SystemSettingsPage />);
    await userEvent.click((await screen.findAllByRole('button', { name: 'Edit' }))[0]!);
    const box = screen.getByDisplayValue('model-a');
    await userEvent.clear(box);
    await userEvent.type(box, 'model-b');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        '/admin/system-settings/ai_format_model',
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ value: 'model-b' }) }),
      ),
    );
  });

  it('sends the Slack reactions as a comma list, trimmed and without blanks', async () => {
    adminFetch.mockResolvedValue({
      settings: [
        { key: 'slack_ack_reactions', value: 'eyes', description: '', updatedBy: null, updatedAt: '2027-01-01' },
      ],
    });
    render(<SystemSettingsPage />);
    const edits = await screen.findAllByRole('button', { name: 'Edit' });
    await userEvent.click(edits[edits.length - 1]!);
    const box = screen.getByDisplayValue('eyes');
    await userEvent.clear(box);
    await userEvent.type(box, 'white_check_mark, ,+1');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(adminFetch).toHaveBeenCalledWith(
        '/admin/system-settings/slack_ack_reactions',
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ value: 'white_check_mark,+1' }) }),
      ),
    );
  });

  it('clears the reason after a rate is saved so the next change needs its own', async () => {
    adminFetch.mockResolvedValue(CREDITS);
    render(<CreditSettingsPage />);
    await screen.findByText('No rate is set yet');
    const reasons = screen.getAllByLabelText(/Reason|Why are you/) as HTMLInputElement[];
    const rateReason = reasons[2]!;
    await userEvent.type(rateReason, 'Raise price');
    await userEvent.click(screen.getByRole('button', { name: 'Save rate' }));
    await waitFor(() => expect(rateReason.value).toBe(''));
  });
});
