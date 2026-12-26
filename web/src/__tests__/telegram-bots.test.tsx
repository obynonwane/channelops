import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const api = vi.hoisted(() => ({
  listAll: vi.fn(),
  saveLook: vi.fn(),
  audiences: vi.fn(),
  setAudiences: vi.fn(),
  deletePreview: vi.fn(),
  remove: vi.fn(),
  audienceList: vi.fn(),
  spaceList: vi.fn(),
  saveSpaceLook: vi.fn(),
  removeSpaceLook: vi.fn(),
  addSlackApp: vi.fn(),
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

import TelegramBots from '../components/BotsAndApps';
import SendThrough from '../components/SendThrough';

const bot = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  platform: 'telegram',
  name: `@${id}`,
  status: 'active',
  shared: false,
  channelCount: 2,
  needsAttention: 0,
  look: { displayName: null, description: null, logoUrl: null },
  spaceLooks: 0,
  ...over,
});

const lists = (telegram: unknown[], slack: unknown[] = []) =>
  api.listAll.mockImplementation((platform: string) => Promise.resolve(platform === 'slack' ? slack : telegram));

const choose = async (item: string, row = 0) => {
  fireEvent.click((await screen.findAllByRole('button', { name: /^Manage/ }))[row]!);
  fireEvent.click(await screen.findByRole('menuitem', { name: item }));
};

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('Your Telegram bots', () => {
  it('shows nothing when there is no bot', async () => {
    lists([]);
    const { container } = render(<TelegramBots />);
    await waitFor(() => expect(api.listAll).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('lists each bot with its name, groups and a shared tag, and no Delete for the shared bot', async () => {
    lists([
      bot('shared', { shared: true, name: '@ChannelOpsBot' }),
      bot('acme', { look: { displayName: 'Acme Asia', description: 'News', logoUrl: null } }),
    ]);
    render(<TelegramBots />);
    expect(await screen.findByText('Acme Asia')).toBeTruthy();
    expect(screen.getByText('Shared ChannelOps bot')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /^Manage/ })[0]!);
    expect(screen.queryByRole('menuitem', { name: 'Delete…' })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: /^Manage/ })[1]!);
    expect(screen.getAllByRole('menuitem', { name: 'Delete…' })).toHaveLength(1);
  });

  it('links each ready bot with groups to its groups on the Channels page, and no pending or empty one', async () => {
    lists([
      bot('acme', { channelCount: 3 }),
      bot('empty', { channelCount: 0 }),
      bot('wait', { channelCount: 2, status: 'pending' }),
    ]);
    render(<TelegramBots />);
    const links = await screen.findAllByRole('link', { name: /Manage groups/ });
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute('href')).toBe('/channels?platform=telegram&connectionId=acme');
  });

  it('says how many of a bot\u2019s groups need attention, and says nothing when none do', async () => {
    lists([bot('acme', { channelCount: 3, needsAttention: 2 }), bot('calm', { channelCount: 1, needsAttention: 0 })]);
    render(<TelegramBots />);
    expect(await screen.findByText(/3 groups · 2 need attention/)).toBeTruthy();
    expect(screen.queryByText(/1 needs attention/)).toBeNull();
    expect(screen.getAllByText(/attention/)).toHaveLength(1);
  });

  it('saves a look', async () => {
    lists([bot('acme')]);
    api.saveLook.mockResolvedValue({ ok: true });
    render(<TelegramBots />);
    await choose('Name and picture');
    fireEvent.change(screen.getByLabelText(/Name in your list/), { target: { value: 'Acme Asia' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() =>
      expect(api.saveLook).toHaveBeenCalledWith('acme', { displayName: 'Acme Asia', description: '', logoUrl: '' }),
    );
  });

  it('limits a bot to the chosen audiences', async () => {
    lists([bot('acme')]);
    api.audiences.mockResolvedValue({ audiences: [] });
    api.audienceList.mockResolvedValue({ audiences: [{ id: 'a1', name: 'Asia' }] });
    api.setAudiences.mockResolvedValue({ ok: true });
    render(<TelegramBots />);
    await choose('Limit to audiences');
    fireEvent.click(await screen.findByLabelText('Asia'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(api.setAudiences).toHaveBeenCalledWith('acme', ['a1']));
  });

  it('says which groups a delete would remove, and deletes only after confirming', async () => {
    lists([bot('acme')]);
    api.deletePreview.mockResolvedValue({
      name: '@acme',
      channelsRemoved: [{ id: 'c1', name: 'Asia group' }],
      channelsRemovedTotal: 1,
      alsoRemoved: ['its stored keys'],
    });
    api.remove.mockResolvedValue({ ok: true });
    render(<TelegramBots />);
    await choose('Delete…');
    expect(await screen.findByText(/Asia group/)).toBeTruthy();
    expect(api.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Delete this bot'));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('acme'));
  });
});

describe('Send through', () => {
  it('is hidden with one bot, because there is nothing to choose', async () => {
    lists([bot('acme')]);
    const { container } = render(<SendThrough value={{}} onChange={vi.fn()} />);
    await waitFor(() => expect(api.listAll).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('chooses a bot, and clears the choice for "each group\'s own bot"', async () => {
    lists([bot('a'), bot('b', { look: { displayName: 'Asia bot', description: null, logoUrl: null } })]);
    const onChange = vi.fn();
    const { rerender } = render(<SendThrough value={{}} onChange={onChange} />);
    const select = (await screen.findByLabelText(/Send Telegram messages through/)) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'b' } });
    expect(onChange).toHaveBeenCalledWith({ telegram: 'b' });
    rerender(<SendThrough value={{ telegram: 'b', slack: 'x' }} onChange={onChange} />);
    fireEvent.change(select, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith({ slack: 'x' });
  });

  it("offers the customer's own Slack apps, not the shared one", async () => {
    lists(
      [],
      [
        bot('shared', { platform: 'slack', shared: true }),
        bot('own', { platform: 'slack', look: { displayName: 'Acme Slack', description: null, logoUrl: null } }),
        bot('waiting', { platform: 'slack', status: 'pending' }),
      ],
    );
    const onChange = vi.fn();
    render(<SendThrough value={{}} onChange={onChange} />);
    const select = (await screen.findByLabelText(/Send Slack messages through/)) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(["Each channel's own app", 'Acme Slack']);
    fireEvent.change(select, { target: { value: 'own' } });
    expect(onChange).toHaveBeenCalledWith({ slack: 'own' });
  });
});

describe('Your Slack apps', () => {
  it('lists only own apps, with the app wording, and an install link for one not installed yet', async () => {
    lists(
      [],
      [
        bot('shared', { platform: 'slack', shared: true }),
        bot('own', { platform: 'slack', name: 'Acme', status: 'pending' }),
      ],
    );
    api.deletePreview.mockResolvedValue({
      name: 'Acme',
      channelsRemoved: [],
      channelsRemovedTotal: 0,
      alsoRemoved: [],
    });
    render(<TelegramBots platform="slack" />);
    expect(await screen.findByText('Your Slack apps')).toBeTruthy();
    expect(screen.queryByText('Shared ChannelOps bot')).toBeNull();
    expect(screen.getByText('Not installed yet')).toBeTruthy();
    expect(screen.getByText('Install in Slack').getAttribute('href')).toBe(
      'http://api.test/api/connectors/slack/apps/own/install',
    );
    await choose('Delete…');
    expect(await screen.findByRole('button', { name: 'Delete this app' })).toBeTruthy();
  });
});

describe('Look in a Space', () => {
  it('saves only the filled fields for the chosen Space', async () => {
    lists([], [bot('acme', { platform: 'slack' })]);
    api.spaceList.mockResolvedValue({ spaces: [{ id: 'sp-1', name: 'Asia' }] });
    api.saveSpaceLook.mockResolvedValue({ ok: true });
    render(<TelegramBots platform="slack" />);
    await choose('Look in a Space');
    const save = (await screen.findByText('Save for this Space')) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(await screen.findByLabelText('Space'), { target: { value: 'sp-1' } });
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Name partners see in this Space/), { target: { value: 'Acme Asia' } });
    fireEvent.click(save);
    await waitFor(() => expect(api.saveSpaceLook).toHaveBeenCalledWith('acme', 'sp-1', { displayName: 'Acme Asia' }));
  });

  it("goes back to the bot's own look", async () => {
    lists([], [bot('acme', { platform: 'slack' })]);
    api.spaceList.mockResolvedValue({ spaces: [{ id: 'sp-1', name: 'Asia' }] });
    api.removeSpaceLook.mockResolvedValue({ ok: true });
    render(<TelegramBots platform="slack" />);
    await choose('Look in a Space');
    fireEvent.change(await screen.findByLabelText('Space'), { target: { value: 'sp-1' } });
    fireEvent.click(screen.getByText(/own look here/));
    await waitFor(() => expect(api.removeSpaceLook).toHaveBeenCalledWith('acme', 'sp-1'));
  });
});
