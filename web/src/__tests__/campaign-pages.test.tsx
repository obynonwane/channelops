import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const update = vi.fn();
const addAnnouncement = vi.fn();
const removeAnnouncement = vi.fn();
const available = vi.fn();
const list = vi.fn();
const get = vi.fn();

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('../lib/api', () => ({
  campaigns: {
    update: (...a: unknown[]) => update(...a),
    addAnnouncement: (...a: unknown[]) => addAnnouncement(...a),
    removeAnnouncement: (...a: unknown[]) => removeAnnouncement(...a),
    available: (...a: unknown[]) => available(...a),
    list: (...a: unknown[]) => list(...a),
    get: (...a: unknown[]) => get(...a),
  },
}));

import CampaignDetailView, { type CampaignDetail } from '../components/CampaignDetailView';
import CampaignChoice from '../components/CampaignChoice';

const item = (n: number, order: number, status = 'draft') => ({
  id: `link-${n}`,
  announcementId: `ann-${n}`,
  sendOrder: order,
  title: `Message ${n}`,
  status,
  createdAt: '2026-12-01T00:00:00Z',
});

const detail = (overrides: Partial<CampaignDetail> = {}): CampaignDetail => ({
  campaign: { id: 'c1', name: 'Launch', description: null, status: 'draft' },
  announcements: [item(1, 0), item(2, 0, 'sent')],
  totals: { draft: 1, scheduled: 0, sent: 1 },
  ...overrides,
});

beforeEach(() => {
  vi.resetAllMocks();
  update.mockResolvedValue({});
  addAnnouncement.mockResolvedValue({});
  removeAnnouncement.mockResolvedValue({});
  available.mockResolvedValue({ announcements: [], nextCursor: null });
});
afterEach(cleanup);

describe('campaign page', () => {
  it('shows how many announcements are drafts, scheduled and sent', () => {
    render(
      <CampaignDetailView
        detail={detail({ totals: { draft: 4, scheduled: 2, sent: 7 } })}
        onBack={vi.fn()}
        onChanged={vi.fn()}
      />,
    );
    expect(screen.getByText('Drafts').previousSibling?.textContent).toBe('4');
    expect(screen.getByText('Scheduled').previousSibling?.textContent).toBe('2');
    expect(screen.getByText('Sent', { selector: 'div' }).previousSibling?.textContent).toBe('7');
  });

  it('changes the status and reloads', async () => {
    const onChanged = vi.fn();
    render(<CampaignDetailView detail={detail()} onBack={vi.fn()} onChanged={onChanged} />);
    fireEvent.change(screen.getByLabelText('Campaign status'), { target: { value: 'active' } });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith('c1', { status: 'active' });
  });

  it('says so in plain words when a change did not save', async () => {
    update.mockRejectedValue(new Error('x'));
    render(<CampaignDetailView detail={detail()} onBack={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Campaign status'), { target: { value: 'completed' } });
    expect((await screen.findByRole('alert')).textContent).toContain('did not save');
  });

  it('describes controls that exist when it is empty', () => {
    render(
      <CampaignDetailView
        detail={detail({ announcements: [], totals: { draft: 0, scheduled: 0, sent: 0 } })}
        onBack={vi.fn()}
        onChanged={vi.fn()}
      />,
    );
    expect(screen.getByText(/No announcements in this campaign yet/)).toBeTruthy();
    expect(screen.getAllByText('Add an announcement').length).toBeGreaterThan(0);
  });

  it('lists announcements that are in no campaign and adds the one chosen', async () => {
    available.mockResolvedValue({
      announcements: [{ id: 'free-1', title: 'Loose draft', status: 'draft', createdAt: '2026-12-01T00:00:00Z' }],
      nextCursor: null,
    });
    const onChanged = vi.fn();
    render(<CampaignDetailView detail={detail()} onBack={vi.fn()} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add an announcement' }));
    expect(await screen.findByText('Loose draft')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(addAnnouncement).toHaveBeenCalledWith('c1', 'free-1'));
    expect(onChanged).toHaveBeenCalled();
  });

  it('says there is nothing to add when every announcement is in a campaign', async () => {
    render(<CampaignDetailView detail={detail()} onBack={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add an announcement' }));
    expect(await screen.findByText(/Nothing to add/)).toBeTruthy();
  });

  it('takes an announcement out by its announcement id, keeping the announcement', async () => {
    render(<CampaignDetailView detail={detail()} onBack={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('Take Message 2 out of this campaign'));
    await waitFor(() => expect(removeAnnouncement).toHaveBeenCalledWith('c1', 'ann-2'));
  });

  it('moves an item by giving every item its own place', async () => {
    render(<CampaignDetailView detail={detail()} onBack={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.click(screen.getAllByTitle('Move up')[1]!);
    await waitFor(() => expect(addAnnouncement).toHaveBeenCalledTimes(1));
    expect(addAnnouncement).toHaveBeenCalledWith('c1', 'ann-1', 1);
  });
});

describe('composer campaign choice', () => {
  const campaigns = [
    { id: 'a', name: 'Open one', status: 'active' },
    { id: 'b', name: 'Done one', status: 'completed' },
  ];

  it('offers the open campaigns of the Space and reports the choice', async () => {
    list.mockResolvedValue({ campaigns });
    const onChange = vi.fn();
    render(<CampaignChoice spaceId="s1" value="" onChange={onChange} />);
    const select = await screen.findByLabelText(/Campaign/);
    expect(screen.getByText('Open one')).toBeTruthy();
    expect(screen.queryByText('Done one')).toBeNull();
    fireEvent.change(select, { target: { value: 'a' } });
    expect(onChange).toHaveBeenCalledWith('a');
  });

  it('clears a choice that belongs to another Space', async () => {
    list.mockResolvedValue({ campaigns });
    const onChange = vi.fn();
    render(<CampaignChoice spaceId="s2" value="elsewhere" onChange={onChange} />);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(''));
  });

  it('keeps a choice that is beyond the first page when it is in this Space', async () => {
    list.mockResolvedValue({ campaigns, nextCursor: 'more' });
    get.mockResolvedValue({ campaign: { id: 'far', name: 'Far away', status: 'active', spaceId: 's1' } });
    const onChange = vi.fn();
    render(<CampaignChoice spaceId="s1" value="far" onChange={onChange} />);
    expect(await screen.findByText('Far away')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('clears a choice beyond the first page when it belongs to another Space', async () => {
    list.mockResolvedValue({ campaigns, nextCursor: 'more' });
    get.mockResolvedValue({ campaign: { id: 'far', name: 'Far away', status: 'active', spaceId: 'other' } });
    const onChange = vi.fn();
    render(<CampaignChoice spaceId="s1" value="far" onChange={onChange} />);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(''));
  });

  it('points to creating one when the Space has none', async () => {
    list.mockResolvedValue({ campaigns: [] });
    render(<CampaignChoice spaceId="s1" value="" onChange={vi.fn()} />);
    expect(await screen.findByText(/No campaigns in this Space yet/)).toBeTruthy();
    expect(screen.getByText('Create one').getAttribute('href')).toBe('/campaigns');
  });
});
