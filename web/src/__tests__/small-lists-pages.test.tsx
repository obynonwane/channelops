import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const templateList = vi.fn();
const campaignList = vi.fn();
const audienceList = vi.fn();
const fetchMock = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  announcementTemplates: { list: (...a: unknown[]) => templateList(...a) },
  campaigns: { list: (...a: unknown[]) => campaignList(...a) },
  audiences: { list: (...a: unknown[]) => audienceList(...a) },
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ activeSpaceId: 'space-1', activeSpace: { name: 'Main' }, joinedSpaces: [] }),
}));

import TemplatesPage from '../app/(app)/announcements/templates/page';
import CampaignsPage from '../app/(app)/campaigns/page';
import ApiKeysPage from '../app/(app)/settings/api-keys/page';
import { allAudiences } from '../lib/all-audiences';

const template = (n: number) => ({
  id: `t${n}`,
  name: `Template ${n}`,
  category: null,
  description: null,
  source: 'Hello',
  visibility: 'org',
  createdBy: 'u1',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
});

const campaign = (n: number) => ({
  id: `c${n}`,
  name: `Campaign ${n}`,
  description: null,
  status: 'draft',
  spaceId: 'space-1',
  createdAt: '2026-12-01T10:00:00Z',
  announcementCount: 0,
});

const key = (n: number) => ({
  id: `k${n}`,
  name: `Key ${n}`,
  scopes: ['read:channels'],
  keyPreview: '...abcd',
  lastUsedAt: null,
  createdAt: '2026-12-01T10:00:00Z',
});

const json = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

beforeEach(() => {
  templateList.mockReset();
  campaignList.mockReset();
  audienceList.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('templates list', () => {
  it('shows a page with a total, then reaches the next page', async () => {
    templateList
      .mockResolvedValueOnce({ templates: [template(1), template(2)], nextCursor: 'c', total: 3 })
      .mockResolvedValueOnce({ templates: [template(3)], nextCursor: null });
    render(<TemplatesPage />);
    expect(await screen.findByText('Showing 2 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Template 3')).toBeTruthy();
    expect(templateList).toHaveBeenLastCalledWith({ cursor: 'c' });
  });

  it('says so, with Try again, when the first page cannot be read', async () => {
    templateList.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce({ templates: [], nextCursor: null });
    render(<TemplatesPage />);
    expect(await screen.findByText(/Could not load templates/)).toBeTruthy();
    expect(screen.queryByText('No templates yet.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No templates yet.')).toBeTruthy();
  });
});

describe('campaigns list', () => {
  it('reads the Space’s campaigns a page at a time', async () => {
    campaignList
      .mockResolvedValueOnce({ campaigns: [campaign(1), campaign(2)], nextCursor: 'c', total: 3 })
      .mockResolvedValueOnce({ campaigns: [campaign(3)], nextCursor: null });
    render(<CampaignsPage />);
    expect(await screen.findByText('Showing 2 of 3')).toBeTruthy();
    expect(campaignList).toHaveBeenCalledWith('space-1', { cursor: undefined });
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Campaign 3')).toBeTruthy();
    expect(campaignList).toHaveBeenLastCalledWith('space-1', { cursor: 'c' });
  });
});

describe('API keys list', () => {
  it('does not say there are no keys when the first page could not be read', async () => {
    fetchMock.mockReturnValueOnce(Promise.resolve({ ok: false, json: () => Promise.resolve({}) }));
    render(<ApiKeysPage />);
    expect(await screen.findByText(/Could not load API keys/)).toBeTruthy();
    expect(screen.queryByText(/No API keys yet/)).toBeNull();
  });

  it('shows a page with a total, then reaches the next page', async () => {
    fetchMock
      .mockReturnValueOnce(json({ keys: [key(1), key(2)], nextCursor: 'c', total: 3 }))
      .mockReturnValueOnce(json({ keys: [key(3)], nextCursor: null }));
    render(<ApiKeysPage />);
    expect(await screen.findByText('Showing 2 of 3')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('Key 3')).toBeTruthy();
    expect(String(fetchMock.mock.calls[1]![0])).toContain('cursor=c');
  });
});

describe('all audiences', () => {
  it('reads every page, 100 at a time', async () => {
    audienceList
      .mockResolvedValueOnce({ audiences: [{ id: 'a1', name: 'A', channelCount: 1 }], nextCursor: 'next' })
      .mockResolvedValueOnce({ audiences: [{ id: 'a2', name: 'B', channelCount: 0 }], nextCursor: null });
    const all = await allAudiences();
    expect(all.map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(audienceList).toHaveBeenNthCalledWith(1, { limit: 100, cursor: undefined });
    expect(audienceList).toHaveBeenNthCalledWith(2, { limit: 100, cursor: 'next' });
  });

  it('stops after 50 pages and says so, rather than returning a partial list', async () => {
    audienceList.mockResolvedValue({ audiences: [], nextCursor: 'again' });
    await expect(allAudiences()).rejects.toThrow(/more audiences/);
    expect(audienceList).toHaveBeenCalledTimes(50);
  });
});
