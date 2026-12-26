import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, act, waitFor } from '@testing-library/react';

const partnersGet = vi.hoisted(() => vi.fn());
const meCalled = vi.hoisted(() => vi.fn());
let spacesLoaded = true;
let resolveMe: (v: { orgRole: string | null }) => void = () => undefined;

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'p1' }),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  partners: {
    get: partnersGet.mockResolvedValue({
      partner: {
        id: 'p1',
        spaceId: 's1',
        name: 'Acme',
        description: null,
        contactName: null,
        contactEmail: null,
        website: null,
        tags: [],
        createdAt: '2026-01-01T00:00:00Z',
        channels: [],
      },
    }),
    tags: vi.fn().mockResolvedValue({ tags: [] }),
    linkableChannels: vi.fn().mockResolvedValue({ channels: [], nextCursor: null }),
  },
  designatedContacts: { list: vi.fn().mockResolvedValue({ contacts: [] }) },
  fieldDefinitions: { list: vi.fn().mockResolvedValue({ fieldDefinitions: [] }) },
  customFields: { list: vi.fn().mockResolvedValue({ customFields: [] }) },
  auth: {
    me: () => {
      meCalled();
      return new Promise((resolve) => (resolveMe = resolve));
    },
  },
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({
    activeSpaceId: 's1',
    spacesLoaded,
    activeSpace: { id: 's1', name: 'Main', myRole: null },
    joinedSpaces: [],
  }),
}));

import PartnerPage from '../app/(app)/partners/[id]/page';

afterEach(() => {
  cleanup();
  spacesLoaded = true;
});

const noReadOnlyWording = () => {
  expect(screen.queryByText('No channels linked yet.')).toBeNull();
  expect(screen.queryByText('No tags.')).toBeNull();
};

describe('partner page while the person’s role or Spaces are still loading', () => {
  it('shows a spinner, not read-only wording, to an Org Owner outside the Space until the profile loads', async () => {
    render(<PartnerPage />);
    await waitFor(() => expect(partnersGet).toHaveBeenCalled());
    await waitFor(() => expect(meCalled).toHaveBeenCalled());
    expect(screen.queryByText('Acme')).toBeNull();
    noReadOnlyWording();
    await act(async () => resolveMe({ orgRole: 'org_owner' }));
    expect(await screen.findByRole('button', { name: 'Link a channel' })).toBeTruthy();
  });

  it('keeps the spinner for a Space member until their Spaces have loaded', async () => {
    spacesLoaded = false;
    resolveMe({ orgRole: null });
    render(<PartnerPage />);
    await waitFor(() => expect(partnersGet).toHaveBeenCalled());
    await act(async () => resolveMe({ orgRole: null }));
    expect(screen.queryByText('Acme')).toBeNull();
    noReadOnlyWording();
  });
});
