import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

const session = vi.fn();
const me = vi.fn();
const chooseSpace = vi.fn();
const directory = vi.fn();
const join = vi.fn();
const create = vi.fn();
const askToJoin = vi.fn();
const withdrawRequest = vi.fn();
const people = vi.fn();
const signOut = vi.fn();
const push = vi.fn();
const replace = vi.fn();
const router = { push, replace };

vi.mock('../lib/api', () => ({
  auth: {
    session: (...a: unknown[]) => session(...a),
    me: (...a: unknown[]) => me(...a),
    chooseSpace: (...a: unknown[]) => chooseSpace(...a),
    signOut: (...a: unknown[]) => signOut(...a),
  },
  spaces: {
    directory: (...a: unknown[]) => directory(...a),
    join: (...a: unknown[]) => join(...a),
    create: (...a: unknown[]) => create(...a),
    askToJoin: (...a: unknown[]) => askToJoin(...a),
    withdrawRequest: (...a: unknown[]) => withdrawRequest(...a),
    people: (...a: unknown[]) => people(...a),
  },
}));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import ChooseSpacePage from '../app/choose-space/page';

type Entry = Record<string, unknown>;
const space = (over: Entry): Entry => ({
  id: 's1',
  name: 'Support',
  description: 'Handles partner questions',
  status: 'active',
  openToJoin: false,
  isMember: false,
  myRole: null,
  memberCount: 4,
  admins: ['Ada Obi'],
  myRequest: null,
  addedByName: null,
  ...over,
});

const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  session.mockResolvedValue({ user: { id: 'u1', name: 'Sam', email: 's@example.com' } });
  me.mockResolvedValue({ orgRole: null, spaceChosen: false });
  chooseSpace.mockResolvedValue({ ok: true });
  people.mockResolvedValue({ people: [] });
  directory.mockResolvedValue({ spaces: [] });
});

describe('the first-sign-in page', () => {
  it('explains what a Space is, and has no way to skip', async () => {
    directory.mockResolvedValue({ spaces: [space({})] });
    render(<ChooseSpacePage />);
    expect(await screen.findByRole('heading', { name: 'Choose your Space' })).toBeTruthy();
    expect(screen.getByText(/A Space keeps one team's channels, messages and members apart/)).toBeTruthy();
    expect(screen.queryByText(/skip|later|not now/i)).toBeNull();
  });

  it('sends a person who has already chosen to the dashboard', async () => {
    me.mockResolvedValue({ orgRole: null, spaceChosen: true });
    directory.mockResolvedValue({ spaces: [space({ isMember: true, myRole: 'space_viewer' })] });
    render(<ChooseSpacePage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/dashboard'));
  });

  it('sends a person who is not signed in to sign in', async () => {
    session.mockResolvedValue({});
    render(<ChooseSpacePage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
  });

  it('sends a person whose session has ended (no body at all) to sign in', async () => {
    session.mockResolvedValue(null);
    render(<ChooseSpacePage />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
  });

  it('shows the invited Space first, with who invited them and their role', async () => {
    directory.mockResolvedValue({
      spaces: [
        space({ id: 's2', name: 'Marketing', openToJoin: true }),
        space({ isMember: true, myRole: 'space_operator', addedByName: 'Maria Silva' }),
      ],
    });
    render(<ChooseSpacePage />);
    expect(await screen.findByText(/Invited by Maria Silva/)).toBeTruthy();
    expect(screen.getByText(/Operator/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continue in Support' })).toBeTruthy();
  });

  it('continues in a Space the person already belongs to', async () => {
    directory.mockResolvedValue({ spaces: [space({ isMember: true, myRole: 'space_admin' })] });
    render(<ChooseSpacePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continue in Support' }));
    await waitFor(() => expect(chooseSpace).toHaveBeenCalledWith('s1'));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));
    expect(localStorage.getItem('channelops_active_space')).toBe('s1');
  });

  it('joins an open Space as a viewer and says so plainly', async () => {
    join.mockResolvedValue({ ok: true });
    directory.mockResolvedValue({ spaces: [space({ id: 's2', name: 'Marketing', openToJoin: true })] });
    render(<ChooseSpacePage />);
    expect(await screen.findByText(/You will join as a viewer/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await waitFor(() => expect(join).toHaveBeenCalledWith('s2'));
    await waitFor(() => expect(chooseSpace).toHaveBeenCalledWith('s2'));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));
  });

  it('asks to join a Space that is by invitation, and shows the request as sent', async () => {
    askToJoin.mockResolvedValue({ request: { id: 'r1', status: 'pending', lastNotifiedAt: new Date().toISOString() } });
    directory.mockResolvedValue({ spaces: [space({})] });
    render(<ChooseSpacePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ask to join' }));
    await waitFor(() => expect(askToJoin).toHaveBeenCalledWith('s1'));
    expect(await screen.findByText(/Request sent/)).toBeTruthy();
    expect(chooseSpace).not.toHaveBeenCalled();
  });

  it('shows a waiting request with Withdraw, and Send again held for a day', async () => {
    withdrawRequest.mockResolvedValue({ ok: true });
    directory.mockResolvedValue({
      spaces: [space({ myRequest: { id: 'r1', status: 'pending', lastNotifiedAt: new Date().toISOString() } })],
    });
    render(<ChooseSpacePage />);
    expect(await screen.findByText(/Request sent/)).toBeTruthy();
    expect(screen.getByText(/You can send it again tomorrow/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send again' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    await waitFor(() => expect(withdrawRequest).toHaveBeenCalledWith('s1'));
    expect(await screen.findByRole('button', { name: 'Ask to join' })).toBeTruthy();
  });

  it('lets a request be sent again after a day', async () => {
    askToJoin.mockResolvedValue({ request: { id: 'r1', status: 'pending', lastNotifiedAt: new Date().toISOString() } });
    directory.mockResolvedValue({
      spaces: [
        space({
          myRequest: { id: 'r1', status: 'pending', lastNotifiedAt: new Date(Date.now() - DAY - 1000).toISOString() },
        }),
      ],
    });
    render(<ChooseSpacePage />);
    const again = await screen.findByRole('button', { name: 'Send again' });
    expect(again.hasAttribute('disabled')).toBe(false);
    fireEvent.click(again);
    await waitFor(() => expect(askToJoin).toHaveBeenCalledWith('s1'));
  });

  it('shows the create card only to people who may create a Space', async () => {
    directory.mockResolvedValue({ spaces: [space({ openToJoin: true })] });
    me.mockResolvedValue({ orgRole: null, spaceChosen: false });
    const first = render(<ChooseSpacePage />);
    await screen.findByRole('button', { name: 'Join' });
    expect(screen.queryByText('Create a new Space')).toBeNull();
    first.unmount();

    me.mockResolvedValue({ orgRole: 'org_admin', spaceChosen: false });
    render(<ChooseSpacePage />);
    expect(await screen.findByText('Create a new Space')).toBeTruthy();
  });

  it('creates a Space and goes straight in', async () => {
    me.mockResolvedValue({ orgRole: 'org_owner', spaceChosen: false });
    create.mockResolvedValue({ space: { id: 's9', name: 'Growth' } });
    directory.mockResolvedValue({ spaces: [space({ isMember: true, myRole: 'space_admin' })] });
    render(<ChooseSpacePage />);
    fireEvent.click(await screen.findByText('Create a new Space'));
    fireEvent.change(screen.getByPlaceholderText('Space name'), { target: { value: 'Growth' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create and continue' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ name: 'Growth' }));
    await waitFor(() => expect(chooseSpace).toHaveBeenCalledWith('s9'));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));
  });

  it('still offers Ask to join on every closed Space when nothing is open', async () => {
    directory.mockResolvedValue({ spaces: [space({}), space({ id: 's2', name: 'Finance' })] });
    render(<ChooseSpacePage />);
    expect(await screen.findAllByRole('button', { name: 'Ask to join' })).toHaveLength(2);
  });

  it('opens the people of a Space with their roles and no emails', async () => {
    people.mockResolvedValue({
      people: [
        { name: 'Ada Obi', role: 'space_admin' },
        { name: 'Tunde Bello', role: 'space_viewer' },
      ],
    });
    directory.mockResolvedValue({ spaces: [space({ openToJoin: true })] });
    render(<ChooseSpacePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'See who is in it' }));
    const panel = await screen.findByRole('dialog');
    expect(within(panel).getByText('Ada Obi')).toBeTruthy();
    expect(within(panel).getByText('Space Admin')).toBeTruthy();
    expect(within(panel).getByText('Viewer')).toBeTruthy();
    expect(panel.textContent).not.toContain('@');
  });

  it('always offers a way out, and says so when there is nothing to choose', async () => {
    signOut.mockResolvedValue({});
    directory.mockResolvedValue({ spaces: [] });
    render(<ChooseSpacePage />);
    expect(await screen.findByText(/no Spaces to join yet/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(signOut).toHaveBeenCalled());
    await waitFor(() => expect(push).toHaveBeenCalledWith('/sign-in'));
  });

  it('does not make a second Space when the first one was made but entering it failed', async () => {
    me.mockResolvedValue({ orgRole: 'org_owner', spaceChosen: false });
    create.mockResolvedValue({ space: { id: 's9', name: 'Growth' } });
    chooseSpace.mockRejectedValueOnce(new Error('network')).mockResolvedValue({ ok: true });
    directory.mockResolvedValue({ spaces: [space({ isMember: true, myRole: 'space_admin' })] });
    render(<ChooseSpacePage />);
    fireEvent.click(await screen.findByText('Create a new Space'));
    fireEvent.change(screen.getByPlaceholderText('Space name'), { target: { value: 'Growth' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create and continue' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Create and continue' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard'));
    expect(create).toHaveBeenCalledTimes(1);
  });
});
