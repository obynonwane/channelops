import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  availability: vi.fn(),
  numbers: vi.fn(),
  acceptRisk: vi.fn(),
  pair: vi.fn(),
  pairing: vi.fn(),
  groups: vi.fn(),
  addGroups: vi.fn(),
  status: vi.fn(),
  unlink: vi.fn(),
}));
vi.mock('../lib/whatsapp-linked-api', () => ({ whatsappLinked: api }));
vi.mock('../lib/use-org-role', () => ({ useOrgRole: () => 'org_owner' }));
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async () => 'data:image/png;base64,AAAA') } }));
vi.mock('../components/ChannelEnvAndAudience', () => ({
  default: ({ onEnvChange }: { onEnvChange: (v: 'test') => void }) => (
    <button onClick={() => onEnvChange('test')}>Test only</button>
  ),
  audienceReady: (env: string, names: string[]) => env === 'test' || names.length > 0,
  envAndAudiences: (env: string) => ({ env, audiences: [] }),
}));

import LinkedPhoneCard from '../app/(app)/settings/integrations/whatsapp-linked/linked-card';

const usage = {
  status: 'active',
  statusText: 'Connected',
  sentToday: 4,
  dailyLimit: 50,
  pausedAfterErrors: false,
  lastSeenAt: null,
};

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.availability.mockResolvedValue({ available: true, noticeVersion: '2027-01-02' });
  api.numbers.mockResolvedValue({ numbers: [] });
  api.status.mockResolvedValue(usage);
});

describe('linked phone card', () => {
  it('shows nothing when staff have not switched the method on', async () => {
    api.availability.mockResolvedValue({ available: false, noticeVersion: '2027-01-02' });
    const { container } = render(<LinkedPhoneCard />);
    await waitFor(() => expect(api.availability).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('lists each number with its state and how many messages went out today', async () => {
    api.numbers.mockResolvedValue({
      numbers: [
        { id: 'c1', name: 'Support phone', status: 'active', statusText: 'Connected', lastSeenAt: null },
        { id: 'c2', name: 'Old phone', status: 'needs_relink', statusText: 'Link again', lastSeenAt: null },
      ],
    });
    render(<LinkedPhoneCard />);
    expect(await screen.findByText('Support phone')).toBeInTheDocument();
    expect(await screen.findByText('4 of 50 messages sent today')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Link again' })).toHaveLength(1);
  });

  it('asks before unlinking, then unlinks', async () => {
    api.numbers.mockResolvedValue({
      numbers: [{ id: 'c1', name: 'Support phone', status: 'active', statusText: 'Connected', lastSeenAt: null }],
    });
    api.unlink.mockResolvedValue({ ok: true });
    render(<LinkedPhoneCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Unlink' }));
    expect(api.unlink).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, unlink' }));
    await waitFor(() => expect(api.unlink).toHaveBeenCalledWith('c1'));
  });

  it('walks from the risk notice to the chosen groups', async () => {
    api.acceptRisk.mockResolvedValue({ acceptanceId: 'acc' });
    api.pair.mockResolvedValue({ connectionId: 'c9' });
    api.pairing.mockResolvedValue({ status: 'active', statusText: 'Connected', qr: undefined });
    api.groups.mockResolvedValue({
      loading: false,
      targets: [
        { jid: 'g1@g.us', kind: 'group', name: 'Partners', canPost: true },
        { jid: 'g2@g.us', kind: 'group', name: 'Admins only', canPost: false },
        { jid: '120@newsletter', kind: 'newsletter', name: 'Partner news', canPost: true },
      ],
    });
    api.addGroups.mockResolvedValue({ channelIds: ['x'], refused: [] });
    render(<LinkedPhoneCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Link a phone' }));

    const next = screen.getByRole('button', { name: 'Continue' });
    expect(next).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/I understand the risk/));
    fireEvent.click(next);
    fireEvent.click(await screen.findByRole('button', { name: /Scan a code/ }));
    expect(api.pair).toHaveBeenCalledWith({ acceptanceId: 'acc', method: 'qr' });

    fireEvent.click(await screen.findByLabelText('Partners'));
    expect(screen.getByLabelText(/Admins only/)).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/Partner news/));
    expect(screen.getByText('Channel')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Test only' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add 2 selected' }));
    expect(await screen.findByText('Your phone is linked')).toBeInTheDocument();
    expect(api.addGroups).toHaveBeenCalledWith('c9', {
      jids: ['g1@g.us', '120@newsletter'],
      env: 'test',
      audiences: [],
    });
  });

  it('says when the channels could not be loaded', async () => {
    api.numbers.mockResolvedValue({
      numbers: [{ id: 'c1', name: 'Support phone', status: 'active', statusText: 'Connected', lastSeenAt: null }],
    });
    api.groups.mockResolvedValue({
      loading: false,
      channelsUnavailable: true,
      targets: [{ jid: 'g1@g.us', kind: 'group', name: 'Partners', canPost: true }],
    });
    render(<LinkedPhoneCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add groups' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Your channels could not be loaded');
    expect(screen.getByLabelText('Partners')).toBeInTheDocument();
  });

  it('needs a real phone number for the typed code', async () => {
    api.acceptRisk.mockResolvedValue({ acceptanceId: 'acc' });
    render(<LinkedPhoneCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Link a phone' }));
    fireEvent.click(screen.getByLabelText(/I understand the risk/));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const getCode = await screen.findByRole('button', { name: 'Get code' });
    expect(getCode).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Phone number with country code'), {
      target: { value: '+234 801 234 5678' },
    });
    expect(getCode).toBeEnabled();
  });
});
