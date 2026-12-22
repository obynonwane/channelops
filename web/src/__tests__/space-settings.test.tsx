import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const get = vi.fn();
const update = vi.fn();
const members = vi.fn();
const memberCandidates = vi.fn();
const addMember = vi.fn();
const setMemberRole = vi.fn();
const removeMember = vi.fn();
const me = vi.fn();
const list = vi.fn();

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 's-1' }) }));
vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock('../lib/api', () => ({
  spaces: {
    joinRequests: () => Promise.resolve({ requests: [] }),
    list: (...a: unknown[]) => list(...a),
    get: (...a: unknown[]) => get(...a),
    update: (...a: unknown[]) => update(...a),
    members: (...a: unknown[]) => members(...a),
    memberCandidates: (...a: unknown[]) => memberCandidates(...a),
    addMember: (...a: unknown[]) => addMember(...a),
    setMemberRole: (...a: unknown[]) => setMemberRole(...a),
    removeMember: (...a: unknown[]) => removeMember(...a),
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
  list.mockResolvedValue({ spaces: [space({ myRole: 'space_admin' })] });
  members.mockResolvedValue({ members: [member('u-1', 'Ada', 'space_admin'), member('u-2', 'Bo', 'space_viewer')] });
  memberCandidates.mockResolvedValue({ users: [{ id: 'u-3', name: 'Cy', email: 'cy@x.com' }] });
  me.mockResolvedValue({ orgRole: null });
  update.mockImplementation(async (_id: string, body: Record<string, unknown>) => ({ space: space(body) }));
});

describe('Space settings page', () => {
  it('tells a member who does not run the Space that they cannot change these settings, and shows no controls', async () => {
    list.mockResolvedValue({ spaces: [space({ myRole: 'space_viewer' })] });
    render(<SpaceSettingsPage />);
    expect(await screen.findByText(/Only people who run this Space can open this page/)).toBeTruthy();
    expect(screen.queryByLabelText(/Open to join/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Add member/ })).toBeNull();
  });

  it('shows only the failure, not a permission line, when the Space cannot be loaded', async () => {
    get.mockRejectedValue(new Error('Too many requests. Please slow down.'));
    render(<SpaceSettingsPage />);
    expect(await screen.findByText('Too many requests. Please slow down.')).toBeTruthy();
    expect(screen.queryByText(/Only people who run this Space can open this page/)).toBeNull();
  });

  it('shows a Space Admin the details, who can join, approval and members controls', async () => {
    render(<SpaceSettingsPage />);
    expect(await screen.findByLabelText(/Open to join/)).toBeTruthy();
    expect(screen.getByText('Ada')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Add member/ })).toBeTruthy();
  });

  it('lets an Org Admin who is not in the Space use the controls', async () => {
    list.mockResolvedValue({ spaces: [] });
    me.mockResolvedValue({ orgRole: 'org_admin' });
    render(<SpaceSettingsPage />);
    expect(await screen.findByLabelText(/Open to join/)).toBeTruthy();
  });

  it('saves the Open to join switch', async () => {
    render(<SpaceSettingsPage />);
    fireEvent.click(await screen.findByLabelText(/Open to join/));
    await waitFor(() => expect(update).toHaveBeenCalledWith('s-1', { openToJoin: true }));
  });

  it('asks for a second Space Admin before approval is turned on, and turns it on only after confirming', async () => {
    render(<SpaceSettingsPage />);
    fireEvent.click(await screen.findByLabelText(/Require approval/));
    expect(await screen.findByText(/second Space Admin/)).toBeTruthy();
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Turn on anyway/ }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('s-1', { approvalMode: true }));
  });

  it('turns approval on straight away when the Space already has two Space Admins', async () => {
    members.mockResolvedValue({ members: [member('u-1', 'Ada', 'space_admin'), member('u-2', 'Bo', 'space_admin')] });
    render(<SpaceSettingsPage />);
    fireEvent.click(await screen.findByLabelText(/Require approval/));
    await waitFor(() => expect(update).toHaveBeenCalledWith('s-1', { approvalMode: true }));
    expect(screen.queryByText(/second Space Admin/)).toBeNull();
  });

  it('adds, re-roles and removes members, showing the API message when refused', async () => {
    render(<SpaceSettingsPage />);
    const select = (await screen.findByLabelText('Person to add')) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'u-3' } });
    fireEvent.click(screen.getByRole('button', { name: /Add member/ }));
    await waitFor(() => expect(addMember).toHaveBeenCalledWith('s-1', { userId: 'u-3', role: 'space_viewer' }));

    fireEvent.change(screen.getByLabelText('Role of Bo'), { target: { value: 'space_operator' } });
    await waitFor(() => expect(setMemberRole).toHaveBeenCalledWith('s-1', 'u-2', 'space_operator'));

    removeMember.mockRejectedValueOnce(new Error('Only a Space Admin of this Space can manage its members'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Bo' }));
    expect(await screen.findByText(/Only a Space Admin of this Space can manage/)).toBeTruthy();
  });
});
