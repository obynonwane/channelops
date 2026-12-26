'use client';

import { useEffect, useRef, useState } from 'react';
import { bringBotApi, type ChatCheck } from './bring-bot-api';
import { isChatId } from './parse-chat-lines';

/** The Name box of a chat being added: Telegram's title fills it once the chat ID is entered, and the person can change it. */
export function useChatName(botId: string) {
  const [chatId, setChatId] = useState('');
  const [name, setName] = useState('');
  const [filled, setFilled] = useState(false);
  const [looking, setLooking] = useState(false);
  const [found, setFound] = useState<ChatCheck | null>(null);
  const typed = useRef('');
  const asking = useRef(0);
  useEffect(() => {
    typed.current = name;
  }, [name]);

  async function lookUp(id: string, bot: string) {
    const wanted = id.trim();
    if (!isChatId(wanted)) return;
    const mine = ++asking.current;
    setLooking(true);
    try {
      const chat = await bringBotApi.chatName(wanted, bot || undefined);
      if (mine !== asking.current) return;
      setFound(chat);
      if (chat.ok && chat.name && !typed.current.trim()) {
        setName(chat.name);
        setFilled(true);
      }
    } catch {
      if (mine === asking.current) setFound(null);
    }
    if (mine === asking.current) setLooking(false);
  }

  function forgetFilledName() {
    asking.current += 1;
    setLooking(false);
    setFound(null);
    if (!filled) return;
    setName('');
    setFilled(false);
  }

  return {
    chatId,
    name,
    looking,
    problem: found && !found.ok ? found.reason : undefined,
    changeChatId(value: string) {
      setChatId(value);
      forgetFilledName();
    },
    leaveChatId: () => lookUp(chatId, botId),
    changeBot(id: string) {
      forgetFilledName();
      typed.current = filled ? '' : typed.current;
      if (chatId.trim()) void lookUp(chatId, id);
    },
    changeName(value: string) {
      setName(value);
      setFilled(false);
    },
    clear() {
      setChatId('');
      setName('');
      setFilled(false);
      setFound(null);
    },
  };
}
