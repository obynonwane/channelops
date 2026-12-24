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
}));
vi.mock('../lib/connections-api', () => ({ connectionsApi: api }));
vi.mock('../lib/api', () => ({ audiences: { list: (...a: unknown[]) => api.audienceList(...a) } }));

import TelegramBots from '../components/TelegramBots';
import SendThrough from '../components/SendThrough';

const bot = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  platform: 'telegram',
  name: `@${id}`,
  status: 'active',
  shared: false,
  channelCount: 2,
  look: { displayName: null, description: null, logoUrl: null },
  spaceLooks: 0,
  ...over,
});

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('Your Telegram bots', () => {
  it('shows nothing when there is no bot', async () => {
    api.listAll.mockResolvedValue([]);
    const { container } = render(<TelegramBots />);
    await waitFor(() => expect(api.listAll).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('lists each bot with its name, groups and a shared tag, and no Delete for the shared bot', async () => {
    api.listAll.mockResolvedValue([
      bot('shared', { shared: true, name: '@ChannelOpsBot' }),
      bot('acme', { look: { displayName: 'Acme Asia', description: 'News', logoUrl: null } }),
    ]);
    render(<TelegramBots />);
    expect(await screen.findByText('Acme Asia')).toBeTruthy();
    expect(screen.getByText('ChannelOps bot (shared)')).toBeTruthy();
    expect(screen.getAllByText('Delete')).toHaveLength(1);
  });

  it('saves a look', async () => {
    api.listAll.mockResolvedValue([bot('acme')]);
    api.saveLook.mockResolvedValue({ ok: true });
    render(<TelegramBots />);
    fireEvent.click(await screen.findByText('Name and picture'));
    fireEvent.change(screen.getByLabelText(/Name partners see/), { target: { value: 'Acme Asia' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() =>
      expect(api.saveLook).toHaveBeenCalledWith('acme', { displayName: 'Acme Asia', description: '', logoUrl: '' }),
    );
  });

  it('limits a bot to the chosen audiences', async () => {
    api.listAll.mockResolvedValue([bot('acme')]);
    api.audiences.mockResolvedValue({ audiences: [] });
    api.audienceList.mockResolvedValue({ audiences: [{ id: 'a1', name: 'Asia' }] });
    api.setAudiences.mockResolvedValue({ ok: true });
    render(<TelegramBots />);
    fireEvent.click(await screen.findByText('Limit to audiences'));
    fireEvent.click(await screen.findByLabelText('Asia'));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(api.setAudiences).toHaveBeenCalledWith('acme', ['a1']));
  });

  it('says which groups a delete would remove, and deletes only after confirming', async () => {
    api.listAll.mockResolvedValue([bot('acme')]);
    api.deletePreview.mockResolvedValue({
      name: '@acme',
      channelsRemoved: [{ id: 'c1', name: 'Asia group' }],
      channelsRemovedTotal: 1,
      alsoRemoved: ['its stored keys'],
    });
    api.remove.mockResolvedValue({ ok: true });
    render(<TelegramBots />);
    fireEvent.click(await screen.findByText('Delete'));
    expect(await screen.findByText(/Asia group/)).toBeTruthy();
    expect(api.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Delete this bot'));
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith('acme'));
  });
});

describe('Send through', () => {
  it('is hidden with one bot, because there is nothing to choose', async () => {
    api.listAll.mockResolvedValue([bot('acme')]);
    const { container } = render(<SendThrough value={{}} onChange={vi.fn()} />);
    await waitFor(() => expect(api.listAll).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('chooses a bot, and clears the choice for "each group\'s own bot"', async () => {
    api.listAll.mockResolvedValue([
      bot('a'),
      bot('b', { look: { displayName: 'Asia bot', description: null, logoUrl: null } }),
    ]);
    const onChange = vi.fn();
    const { rerender } = render(<SendThrough value={{}} onChange={onChange} />);
    const select = (await screen.findByLabelText(/Send Telegram messages through/)) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'b' } });
    expect(onChange).toHaveBeenCalledWith({ telegram: 'b' });
    rerender(<SendThrough value={{ telegram: 'b', slack: 'x' }} onChange={onChange} />);
    fireEvent.change(select, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith({ slack: 'x' });
  });
});
