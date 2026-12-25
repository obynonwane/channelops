import { describe, it, expect, vi, beforeEach } from 'vitest';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});

import { connectors, channels } from '../lib/api';

const bodyOf = () => JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit).body));

describe('request bodies', () => {
  it('the Telegram invite sends the chosen audiences', async () => {
    await connectors.telegram.invite('s1', ['Partners']);
    expect(bodyOf()).toEqual({ spaceId: 's1', audiences: ['Partners'], env: 'live' });
  });

  it('a test Telegram invite says so and sends no audiences', async () => {
    await connectors.telegram.invite('s1', [], 'test');
    expect(bodyOf()).toEqual({ spaceId: 's1', audiences: [], env: 'test' });
  });

  it('the Discord sync says Live or Test', async () => {
    await connectors.discord.sync('d1', [], 'test');
    expect(bodyOf()).toEqual({ audiences: [], env: 'test' });
  });

  it('assigning a channel to a Space sends the Space and its audiences', async () => {
    await channels.assign('c1', 's1');
    expect(bodyOf()).toEqual({ spaceId: 's1', audiences: [] });
  });
});
