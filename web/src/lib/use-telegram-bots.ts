import { useEffect, useState } from 'react';
import { connectionsApi, type BotConnection } from './connections-api';

function useConnections(platform: string, ownOnly: boolean): BotConnection[] {
  const [list, setList] = useState<BotConnection[]>([]);
  useEffect(() => {
    let stale = false;
    connectionsApi
      .listAll(platform)
      .then((all) => !stale && setList(ownOnly ? all.filter((c) => !c.shared) : all))
      .catch(() => !stale && setList([]));
    return () => {
      stale = true;
    };
  }, [platform, ownOnly]);
  return list;
}

/** The organisation's Telegram bots; an empty list while loading or when they cannot be read. */
export const useTelegramBots = (): BotConnection[] => useConnections('telegram', false);

/** The organisation's own Slack apps that are installed (not the shared ChannelOps app). */
export function useSlackApps(): BotConnection[] {
  return useConnections('slack', true).filter((a) => a.status === 'active');
}
