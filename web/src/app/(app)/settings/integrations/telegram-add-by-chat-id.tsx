'use client';

import ActionRow from '@/components/ActionRow';
import { useState } from 'react';
import { connectors } from '@/lib/api';
import { useChatName } from '@/lib/use-chat-name';
import TelegramBotChoice from '@/components/TelegramBotChoice';
import ChannelEnvAndAudience, {
  audienceReady,
  envAndAudiences,
  type ChannelEnv,
} from '@/components/ChannelEnvAndAudience';

export function TelegramAddByChatId({ onAdded }: { onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [env, setEnv] = useState<ChannelEnv>('live');
  const [audienceNames, setAudienceNames] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState('');
  const [botId, setBotId] = useState('');
  const chat = useChatName(botId);

  async function submit() {
    setBusy(true);
    setError('');
    try {
      const { channel } = await connectors.telegram.addChannel({
        chatId: chat.chatId.trim(),
        chatName: chat.name.trim(),
        ...envAndAudiences(env, audienceNames),
        ...(botId && { connectionId: botId }),
      });
      setAdded(channel.name);
      chat.clear();
      setOpen(false);
      onAdded();
    } catch (err) {
      const reason = err instanceof Error ? err.message.replace(/^Error: /, '') : '';
      setError(
        reason && !/^(HTTP )?\d+$/.test(reason)
          ? reason
          : 'We could not add that chat. Check the chat ID, and that the bot is an admin of it.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="mt-3">
        {added && (
          <p className="text-green-700 text-sm mb-2">
            ✓ <strong>{added}</strong> added.
          </p>
        )}
        <ActionRow
          onClick={() => {
            setAdded('');
            setOpen(true);
          }}
        >
          Add a channel or group by chat ID
        </ActionRow>
      </div>
    );
  }

  return (
    <div
      className="mt-3 rounded-lg p-4 text-sm space-y-3"
      style={{ background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' }}
    >
      <p className="text-slate-600 leading-relaxed">
        Use this for a broadcast channel, where the invite link cannot be used. First make the ChannelOps bot an{' '}
        <strong className="text-slate-700">admin</strong> of the channel, then enter its chat ID. It looks like{' '}
        <code className="text-slate-700">-1001234567890</code>.
      </p>
      <TelegramBotChoice
        value={botId}
        onChange={(id) => {
          setBotId(id);
          chat.changeBot(id);
        }}
      />
      <label className="block">
        <span className="text-slate-600">Chat ID</span>
        <input
          value={chat.chatId}
          onChange={(e) => chat.changeChatId(e.target.value)}
          onBlur={() => void chat.leaveChatId()}
          className="mt-1 w-full rounded-lg px-3 py-2 bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)]"
        />
      </label>
      <label className="block">
        <span className="text-slate-600">Name</span>
        <input
          value={chat.name}
          placeholder={chat.looking ? 'Looking up the name…' : ''}
          onChange={(e) => chat.changeName(e.target.value)}
          className="mt-1 w-full rounded-lg px-3 py-2 bg-white border border-slate-300 text-slate-900 focus:outline-none focus:border-[var(--color-brand)]"
        />
      </label>
      {chat.problem && <p className="text-red-600">{chat.problem}</p>}
      <ChannelEnvAndAudience
        env={env}
        onEnvChange={setEnv}
        audienceNames={audienceNames}
        onAudienceNamesChange={setAudienceNames}
      />
      {error && <p className="text-red-600">{error}</p>}
      <div className="flex items-center gap-3">
        <button
          onClick={submit}
          disabled={busy || !chat.chatId.trim() || !chat.name.trim() || !audienceReady(env, audienceNames)}
          className="primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? 'Adding…' : 'Add'}
        </button>
        <button
          onClick={() => setOpen(false)}
          className="text-slate-600 hover:text-slate-900 text-xs underline underline-offset-2"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
