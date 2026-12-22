import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const partnerList = vi.fn();
const segmentList = vi.fn();

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  partners: { list: (...a: unknown[]) => partnerList(...a) },
  segments: { list: (...a: unknown[]) => segmentList(...a), delete: vi.fn(), evaluate: vi.fn() },
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({
    activeSpaceId: 'space-1',
    joinedSpaces: [{ id: 'space-1', name: 'Main' }],
    setActiveSpaceId: vi.fn(),
  }),
}));
vi.mock('../components/DiscoveryBanner', () => ({ DiscoveryBanner: () => null }));

import PartnersPage from '../app/(app)/partners/page';
import SegmentsPage from '../app/(app)/segments/page';

const partner = (n: number) => ({
  id: `p${n}`,
  spaceId: 'space-1',
  name: `Partner ${n}`,
  description: null,
  contactName: null,
  contactEmail: null,
  website: null,
  tags: [],
  channelCount: 1,
  engagementStatus: 'active',
  lastContactedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
});

beforeEach(() => {
  partnerList.mockReset();
  segmentList.mockReset();
});
afterEach(cleanup);

describe('partners list', () => {
  it('shows a page with a total, then adds the next page', async () => {
    partnerList
      .mockResolvedValueOnce({ partners: [partner(1), partner(2)], nextCursor: 'c', total: 3 })
      .mockResolvedValueOnce({ partners: [partner(3)], nextCursor: null });
    render(<PartnersPage />);
    expect(await screen.findByText('Partner 2')).toBeTruthy();
    expect(screen.getByText('Showing 2 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Partner 3')).toBeTruthy();
    expect(partnerList).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: 'c', spaceId: 'space-1' }));
  });

  it('asks the server for the search and the engagement filter', async () => {
    partnerList.mockResolvedValue({ partners: [partner(1)], nextCursor: null, total: 1 });
    render(<PartnersPage />);
    await screen.findByText('Partner 1');
    fireEvent.change(screen.getByPlaceholderText('Search partners…'), { target: { value: 'acme' } });
    fireEvent.click(screen.getByRole('button', { name: 'At risk' }));
    await waitFor(() =>
      expect(partnerList).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'acme', engagement: 'at_risk', cursor: undefined }),
      ),
    );
  });

  it('says when nothing matches', async () => {
    partnerList
      .mockResolvedValueOnce({ partners: [partner(1)], nextCursor: null, total: 1 })
      .mockResolvedValue({ partners: [], nextCursor: null, total: 0 });
    render(<PartnersPage />);
    await screen.findByText('Partner 1');
    fireEvent.click(screen.getByRole('button', { name: 'Inactive' }));
    expect(await screen.findByText('No partners match. Clear the search or the filter.')).toBeTruthy();
  });
});

describe('segments list', () => {
  it('shows a page with a total, then adds the next page', async () => {
    const seg = (n: number) => ({ id: `s${n}`, spaceId: 'space-1', name: `Segment ${n}`, rules: [], createdAt: '' });
    segmentList
      .mockResolvedValueOnce({ segments: [seg(1), seg(2)], nextCursor: 'c', total: 3 })
      .mockResolvedValueOnce({ segments: [seg(3)], nextCursor: null });
    render(<SegmentsPage />);
    expect(await screen.findByText('Segment 2')).toBeTruthy();
    expect(screen.getByText('Showing 2 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Segment 3')).toBeTruthy();
  });
});
