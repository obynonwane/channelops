import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  listAll: vi.fn(),
  setNameLine: vi.fn(),
  saveLook: vi.fn(),
  spaceList: vi.fn(),
  audienceList: vi.fn(),
}));
vi.mock('../lib/connections-api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  connectionsApi: api,
}));
vi.mock('../lib/api', () => ({
  BASE: 'http://api.test',
  audiences: { list: (...a: unknown[]) => api.audienceList(...a) },
  spaces: { list: (...a: unknown[]) => api.spaceList(...a) },
}));

import BotsAndApps from '../components/BotsAndApps';

const bot = (over: Record<string, unknown> = {}) => ({
  id: 'b1',
  platform: 'telegram',
  name: '@bot',
  status: 'active',
  shared: false,
  managedByChannelOps: false,
  showNameLine: true,
  channelCount: 1,
  needsAttention: 0,
  look: { displayName: null, description: null, logoUrl: null },
  spaceLooks: 0,
  ...over,
});

const openLook = async () => {
  fireEvent.click((await screen.findAllByRole('button', { name: /^Manage/ }))[0]!);
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Name and picture' }));
};

beforeEach(() => {
  vi.resetAllMocks();
  api.spaceList.mockResolvedValue({ spaces: [] });
});
afterEach(cleanup);

describe('the name line setting on the look form', () => {
  it('after the shared bot switch is changed the list is read again, so reopening shows the saved value', async () => {
    api.listAll.mockImplementation((p: string) => Promise.resolve(p === 'telegram' ? [bot({ shared: true })] : []));
    api.setNameLine.mockResolvedValue({ ok: true });
    render(<BotsAndApps />);
    await openLook();
    const before = api.listAll.mock.calls.length;
    fireEvent.click(await screen.findByRole('switch', { name: /Show our name/ }));
    await waitFor(() => expect(api.setNameLine).toHaveBeenCalled());
    await waitFor(() => expect(api.listAll.mock.calls.length).toBeGreaterThan(before));
  });

  it("a customer's own Telegram bot has no Look in a Space, because no name reaches its messages", async () => {
    api.listAll.mockImplementation((p: string) => Promise.resolve(p === 'telegram' ? [bot()] : []));
    render(<BotsAndApps />);
    fireEvent.click((await screen.findAllByRole('button', { name: /^Manage/ }))[0]!);
    await screen.findByRole('menuitem', { name: 'Name and picture' });
    expect(screen.queryByRole('menuitem', { name: 'Look in a Space' })).toBeNull();
  });

  it('the shared bot has a switch, on by default, that saves when changed', async () => {
    api.listAll.mockImplementation((p: string) => Promise.resolve(p === 'telegram' ? [bot({ shared: true })] : []));
    api.setNameLine.mockResolvedValue({ ok: true });
    render(<BotsAndApps />);
    await openLook();
    const box = (await screen.findByRole('switch', {
      name: /Show our name at the top of Telegram messages/,
    })) as HTMLInputElement;
    expect(box.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(box);
    await waitFor(() => expect(api.setNameLine).toHaveBeenCalledWith('b1', false));
  });

  it("a customer's own bot has no switch and says its own name shows above the message", async () => {
    api.listAll.mockImplementation((p: string) => Promise.resolve(p === 'telegram' ? [bot()] : []));
    render(<BotsAndApps />);
    await openLook();
    await screen.findByLabelText(/Name in your list/);
    expect(screen.queryByLabelText(/Name partners see/)).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText(/Telegram shows this bot's own name above every message/)).toBeTruthy();
  });
});
