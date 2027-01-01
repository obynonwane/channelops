'use client';

import { useEffect, useRef, useState } from 'react';
import PrivateChannelHelp from '@/components/PrivateChannelHelp';
import { SUPPORT_EMAIL } from '@/lib/support-email';

interface Props {
  botUsername: string;
  startgroupLink: string;
  startchannelLink?: string;
  inviteCode: string;
  showHelp: boolean;
  onCancel: () => void;
  onRetry: () => void;
}

function messageForAdmin(botUsername: string, link: string, connectLine: string, channelLink: string | undefined) {
  const bot = botUsername ? `ChannelOps bot (@${botUsername})` : 'ChannelOps bot';
  return [
    `Hi, please connect our ${bot} to our Telegram group, [group name]. It takes a minute in Telegram, on a phone or a computer.`,
    `1. Open this link and pick the group [group name]: ${link}`,
    '2. Make the bot an admin: open the group settings (tap or click the group name, then Edit or Manage), choose Administrators, then Add Admin (Add Administrator on a computer), and pick the bot.',
    `If the bot is already in the group, send this message in the group instead: ${connectLine}`,
    ...(channelLink
      ? [
          `If it is a channel, not a group, open this link instead and pick the channel [channel name]: ${channelLink} Then post this message in the channel: ${connectLine}`,
        ]
      : []),
    'The link and code work for 24 hours. Only use them for our group and please do not forward them.',
  ].join('\n');
}

const BOX = { background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' };

export function TelegramWaitingSteps({
  botUsername,
  startgroupLink,
  startchannelLink,
  inviteCode,
  showHelp,
  onCancel,
  onRetry,
}: Props) {
  const [copied, setCopied] = useState<'line' | 'message' | null>(null);
  const connectLine = `/connect ${inviteCode}`;
  const adminMessage = messageForAdmin(botUsername, startgroupLink, connectLine, startchannelLink);

  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    },
    [],
  );

  function copy(what: 'line' | 'message', text: string) {
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopied(what);
        if (resetTimer.current) clearTimeout(resetTimer.current);
        resetTimer.current = setTimeout(() => setCopied(null), 2000);
      })
      .catch(() => {});
  }

  return (
    <div className="mt-2">
      <div className="rounded-lg p-4 text-sm space-y-3" style={BOX}>
        <p className="font-medium">Pick one of these:</p>
        <p className="text-xs text-slate-500 leading-relaxed">
          Anyone who is allowed to add members to the group can add the bot. Only a group admin can make the bot an
          admin, and a bot that is not an admin may not be able to post if the group limits who can write.
        </p>
        <div className="text-slate-600 space-y-1 leading-relaxed">
          <p>
            <strong className="text-slate-700">A. Add the bot with our link.</strong>{' '}
            <a
              href={startgroupLink}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--color-brand)] underline underline-offset-2"
            >
              Open Telegram → Add @{botUsername} to a group
            </a>
            , then make it an <strong className="text-slate-700">admin</strong>.
          </p>
          <p className="text-xs text-slate-500">
            Don&apos;t add the bot from inside Telegram (the add-member screen). That way we cannot tell the group is
            yours.
          </p>
        </div>
        <div className="text-slate-600 space-y-1.5 leading-relaxed">
          <p>
            <strong className="text-slate-700">B. The bot is already in your group?</strong> Send this message in the
            group:
          </p>
          <div className="flex items-center gap-2">
            <code className="text-slate-700 bg-white rounded px-2 py-1 border border-[var(--color-border)]">
              {connectLine}
            </code>
            <button
              onClick={() => copy('line', connectLine)}
              className="text-[var(--color-brand)] text-xs font-medium hover:underline"
            >
              {copied === 'line' ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
        {startchannelLink && (
          <div className="text-slate-600 space-y-1.5 leading-relaxed">
            <p>
              <strong className="text-slate-700">C. Channels, not groups.</strong> Our link for groups cannot list
              channels. Use this one, which adds the bot to a channel as an admin who can post:{' '}
              <a
                href={startchannelLink}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--color-brand)] underline underline-offset-2"
              >
                Open Telegram → Add @{botUsername} to a channel
              </a>
              . Then post this message in the channel:
            </p>
            <code className="inline-block text-slate-700 bg-white rounded px-2 py-1 border border-[var(--color-border)]">
              {connectLine}
            </code>
            <p className="text-xs text-slate-500">
              A channel has no start message, so the bot learns it is yours from this post. You can delete the post
              afterwards.
            </p>
          </div>
        )}
        <div className="text-slate-600 space-y-1.5 leading-relaxed">
          <p>
            <strong className="text-slate-700">D. Not the admin of the group?</strong> Send this message to someone who
            is. They do the steps in their own Telegram and you do not need to be in the group.
          </p>
          <pre className="whitespace-pre-wrap break-words text-xs text-slate-700 bg-white rounded px-2 py-2 border border-[var(--color-border)] font-sans">
            {adminMessage}
          </pre>
          <button
            onClick={() => copy('message', adminMessage)}
            className="text-[var(--color-brand)] text-xs font-medium hover:underline"
          >
            {copied === 'message' ? 'Message copied' : 'Copy message'}
          </button>
        </div>
        <PrivateChannelHelp platform="telegram" />
      </div>
      <div className="flex items-center gap-2 mt-3">
        <span className="inline-block w-3 h-3 rounded-full bg-[#C84000] animate-pulse" />
        <p className="text-slate-600 text-sm">Waiting for the link or the /connect message…</p>
      </div>
      <p className="text-slate-500 text-xs mt-1">The group shows up here within a few seconds.</p>
      <button onClick={onCancel} className="text-slate-500 text-xs mt-3 underline underline-offset-2">
        Cancel
      </button>
      {showHelp && (
        <div className="mt-3 rounded-lg p-3 text-xs space-y-1.5" style={BOX}>
          <p className="text-slate-600 font-medium">Still not detected?</p>
          <ul className="text-slate-500 space-y-1 list-disc list-inside leading-relaxed">
            <li>
              Add the bot with our link, or send the /connect message in the group. Adding it from Telegram&apos;s
              add-member screen is not enough
            </li>
            <li>
              If the bot cannot post, make it an <strong className="text-slate-600">admin</strong>. Only a group admin
              can do that, so ask one if you are not an admin
            </li>
            <li>Some corporate Telegram accounts block bots by policy — check with your IT team</li>
            <li>
              The code lasts 24 hours. Retry gives a new code and the one you already sent stops working, so use it only
              if the message was refused
            </li>
          </ul>
          <div className="flex items-center gap-3 pt-1">
            <button onClick={onRetry} className="text-[var(--color-brand)] text-xs font-medium hover:underline">
              Retry →
            </button>
            <a href={`mailto:${SUPPORT_EMAIL}`} className="text-slate-500 text-xs hover:text-slate-700">
              Talk to support
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
