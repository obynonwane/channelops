import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

const partnerGet = vi.fn();
const contactsList = vi.fn();
const fieldDefsList = vi.fn();
const customFieldsList = vi.fn();
const me = vi.fn();
let myRole: string | null | undefined = 'space_operator';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'p1' }),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  partners: {
    get: (...a: unknown[]) => partnerGet(...a),
    tags: vi.fn().mockResolvedValue({ tags: [] }),
    linkableChannels: vi.fn().mockResolvedValue({ channels: [], nextCursor: null }),
  },
  designatedContacts: { list: (...a: unknown[]) => contactsList(...a) },
  fieldDefinitions: { list: (...a: unknown[]) => fieldDefsList(...a) },
  customFields: { list: (...a: unknown[]) => customFieldsList(...a) },
  auth: { me: (...a: unknown[]) => me(...a) },
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({
    activeSpaceId: 's1',
    spacesLoaded: true,
    activeSpace: { id: 's1', name: 'Main', myRole },
    joinedSpaces: [{ id: 's1', name: 'Main', myRole }],
  }),
}));

import PartnerPage from '../app/(app)/partners/[id]/page';

const partner = {
  id: 'p1',
  spaceId: 's1',
  name: 'Acme',
  description: null,
  contactName: 'Jo',
  contactEmail: 'jo@acme.test',
  website: null,
  tags: ['west'],
  createdAt: '2026-01-01T00:00:00Z',
  channels: [{ id: 'c1', name: 'General', platform: 'slack', env: 'live' }],
};

beforeEach(() => {
  partnerGet.mockReset().mockResolvedValue({ partner });
  contactsList
    .mockReset()
    .mockResolvedValue({ contacts: [{ id: 'k1', name: 'Kim', isPrimary: false, email: 'kim@acme.test' }] });
  fieldDefsList
    .mockReset()
    .mockResolvedValue({ fieldDefinitions: [{ id: 'f1', slug: 'region', label: 'Region', fieldType: 'text' }] });
  customFieldsList.mockReset().mockResolvedValue({ customFields: [] });
  me.mockReset().mockResolvedValue({ orgRole: null });
  myRole = 'space_operator';
});
afterEach(cleanup);

describe('partner page by role: overview', () => {
  it('offers Unlink, Link a channel and Verify contact email to an Operator', async () => {
    render(<PartnerPage />);
    expect(await screen.findByRole('button', { name: 'Unlink' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Link a channel' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Verify contact email' })).toBeTruthy();
  });

  it('offers none of them to a Viewer, who still sees the channels and tags', async () => {
    myRole = 'space_viewer';
    render(<PartnerPage />);
    expect(await screen.findByText('General')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Unlink' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Link a channel' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Verify contact email' })).toBeNull();
    expect(screen.getAllByText('west').length).toBeGreaterThan(0);
  });
});

describe('partner page by role: contacts and custom fields', () => {
  it('lets an Operator add, promote and remove contacts and fill a custom field', async () => {
    render(<PartnerPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Designated contacts' }));
    expect(await screen.findByRole('button', { name: 'Add contact' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Make primary' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Custom fields' }));
    const input = await screen.findByPlaceholderText('Enter region');
    expect((input as HTMLInputElement).disabled).toBe(false);
  });

  it('shows a Viewer the contacts and fields without the buttons, and the field cannot be typed in', async () => {
    myRole = 'space_viewer';
    render(<PartnerPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Designated contacts' }));
    expect(await screen.findByText('Kim')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add contact' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(screen.queryByRole('button', { name: /make primary/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Custom fields' }));
    expect(await screen.findByText('Region')).toBeTruthy();
    expect(screen.getByText('Not set')).toBeTruthy();
    expect(document.querySelector('input')).toBeNull();
  });
});
