import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const partnerList = vi.fn();
const me = vi.fn();
let myRole: string | null | undefined = 'space_operator';

vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  partners: { list: (...a: unknown[]) => partnerList(...a) },
  auth: { me: (...a: unknown[]) => me(...a) },
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({
    activeSpaceId: 'space-1',
    activeSpace: { id: 'space-1', name: 'Main', myRole },
    joinedSpaces: [{ id: 'space-1', name: 'Main' }],
    setActiveSpaceId: vi.fn(),
  }),
}));
vi.mock('../components/DiscoveryBanner', () => ({ DiscoveryBanner: () => null }));

import PartnersPage from '../app/(app)/partners/page';

const partner = {
  id: 'p1',
  spaceId: 'space-1',
  name: 'Partner one',
  description: null,
  contactName: null,
  contactEmail: null,
  website: null,
  tags: [],
  channelCount: 1,
  engagementStatus: 'active',
  lastContactedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
};

beforeEach(() => {
  partnerList.mockReset().mockResolvedValue({ partners: [partner], nextCursor: null, total: 1 });
  me.mockReset().mockResolvedValue({ orgRole: null });
  myRole = 'space_operator';
});
afterEach(cleanup);

describe('partners page by role', () => {
  it('offers Add partner, Import CSV and Remove to an Operator', async () => {
    render(<PartnersPage />);
    expect(await screen.findByText('Partner one')).toBeTruthy();
    expect(screen.getByRole('button', { name: '+ Add partner' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Import CSV' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeTruthy();
  });

  it('offers none of them to a Viewer, who can still see the partner', async () => {
    myRole = 'space_viewer';
    render(<PartnersPage />);
    expect(await screen.findByText('Partner one')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '+ Add partner' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Import CSV' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('tells a Viewer who can add partners when there are none', async () => {
    myRole = 'space_viewer';
    partnerList.mockResolvedValue({ partners: [], nextCursor: null, total: 0 });
    render(<PartnersPage />);
    expect(await screen.findByText('No partners yet. An operator of this Space can add them.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '+ Add partner' })).toBeNull();
  });
});
