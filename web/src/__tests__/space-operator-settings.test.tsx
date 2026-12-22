import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const get = vi.fn();
const members = vi.fn();
const memberCandidates = vi.fn();
const me = vi.fn();
const list = vi.fn();

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 's-1' }) }));
vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock('../lib/api', () => ({
  spaces: {
    joinRequests: () => Promise.resolve({ requests: [] }),
    list: (...a: unknown[]) => list(...a),
    get: (...a: unknown[]) => get(...a),
    update: vi.fn(),
    members: (...a: unknown[]) => members(...a),
    memberCandidates: (...a: unknown[]) => memberCandidates(...a),
    addMember: vi.fn(),
    setMemberRole: vi.fn(),
    removeMember: vi.fn(),
  },
  auth: { me: (...a: unknown[]) => me(...a) },
}));

import SpaceSettingsPage from '../app/(app)/spaces/[id]/settings/page';

const space = (over: Record<string, unknown> = {}) => ({
  id: 's-1',
  name: 'Partners EU',
  description: 'Europe',
  status: 'active',
  approvalMode: false,
  openToJoin: false,
  createdAt: '2026-11-01T00:00:00Z',
  emailDomainId: null,
  emailFromAddress: '',
  emailFromName: '',
  ...over,
});
const member = (userId: string, name: string, role: string) => ({
  userId,
  name,
  email: `${name}@x.com`,
  role,
  addedAt: null,
});

beforeEach(() => {
  vi.resetAllMocks();
  get.mockResolvedValue({ space: space() });
  members.mockResolvedValue({ members: [member('u-1', 'Ada', 'space_admin'), member('u-2', 'Bo', 'space_viewer')] });
  memberCandidates.mockResolvedValue({ users: [{ id: 'u-3', name: 'Cy', email: 'cy@x.com' }] });
  me.mockResolvedValue({ orgRole: null });
});

describe('Space settings for an Operator', () => {
  beforeEach(() => list.mockResolvedValue({ spaces: [space({ myRole: 'space_operator' })] }));

  it('can add people and answer requests to join', async () => {
    render(<SpaceSettingsPage />);
    await screen.findByLabelText(/Open to join/);
    expect(screen.getByRole('button', { name: /Add member/ })).toBeTruthy();
  });

  it('cannot change the name, description, who can join or approval, and says why', async () => {
    render(<SpaceSettingsPage />);
    await screen.findByLabelText(/Open to join/);
    expect((screen.getByLabelText(/Name/) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText(/Description/) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: /Save details/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText(/Open to join/) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getAllByText('Only a Space Admin can change this.')).toHaveLength(3);
  });

  it('cannot change roles, remove people or turn approval on, and says why', async () => {
    render(<SpaceSettingsPage />);
    await screen.findByLabelText(/Open to join/);
    expect(screen.queryByLabelText(/Role of Bo/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Remove Bo/ })).toBeNull();
    expect((screen.getByLabelText(/Require approval/) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("Only a Space Admin can change a person's role or remove someone.")).toBeTruthy();
  });

  it('cannot give the Space Admin role when adding someone', async () => {
    render(<SpaceSettingsPage />);
    const role = (await screen.findByLabelText('Role to give')) as HTMLSelectElement;
    expect([...role.options].map((o) => o.text)).toEqual(['Operator', 'Drafter', 'Viewer']);
  });
});

describe('Space settings for a Space Admin', () => {
  it('keeps the role, removal and approval controls and offers the Space Admin role', async () => {
    list.mockResolvedValue({ spaces: [space({ myRole: 'space_admin' })] });
    render(<SpaceSettingsPage />);
    expect(await screen.findByLabelText(/Role of Bo/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Remove Bo/ })).toBeTruthy();
    expect((screen.getByLabelText(/Require approval/) as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByLabelText(/Open to join/) as HTMLInputElement).disabled).toBe(false);
    const role = screen.getByLabelText('Role to give') as HTMLSelectElement;
    expect([...role.options].map((o) => o.text)).toContain('Space Admin');
  });
});
