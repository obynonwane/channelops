import { useEffect, useState } from 'react';
import { connectionsApi, type BotConnection } from './connections-api';

/** The organisation's Telegram bots; an empty list while loading or when they cannot be read. */
export function useTelegramBots(): BotConnection[] {
  const [bots, setBots] = useState<BotConnection[]>([]);
  useEffect(() => {
    let stale = false;
    connectionsApi
      .listAll('telegram')
      .then((list) => !stale && setBots(list))
      .catch(() => !stale && setBots([]));
    return () => {
      stale = true;
    };
  }, []);
  return bots;
}
