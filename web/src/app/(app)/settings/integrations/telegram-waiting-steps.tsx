'use client';

import { useEffect, useRef, useState } from 'react';

interface Props {
  botUsername: string;
  startgroupLink: string;
  inviteCode: string;
  showHelp: boolean;
  onCancel: () => void;
  onRetry: () => void;
}

const BOX = { background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)' };

export function TelegramWaitingSteps({ botUsername, startgroupLink, inviteCode, showHelp, onCancel, onRetry }: Props) {
  const [copied, setCopied] = useState(false);
  const connectLine = `/connect ${inviteCode}`;

  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    },
    [],
  );

  function copy() {
    navigator.clipboard
      ?.writeText(connectLine)
      .then(() => {
        setCopied(true);
        if (resetTimer.current) clearTimeout(resetTimer.current);
        resetTimer.current = setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {});
  }

  return (
    <div className="mt-2">
      <div className="rounded-lg p-4 text-sm space-y-3" style={BOX}>
        <p className="font-medium">Pick one of these on your phone:</p>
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
            <button onClick={copy} className="text-[var(--color-brand)] text-xs font-medium hover:underline">
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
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
              Make sure the bot is an <strong className="text-slate-600">admin</strong> — not just a member
            </li>
            <li>Some corporate Telegram accounts block bots by policy — check with your IT team</li>
            <li>The code lasts 24 hours. If the message is refused, click Retry for a new code</li>
          </ul>
          <div className="flex items-center gap-3 pt-1">
            <button onClick={onRetry} className="text-[var(--color-brand)] text-xs font-medium hover:underline">
              Retry →
            </button>
            <a href="mailto:support@channelops.io" className="text-slate-500 text-xs hover:text-slate-700">
              Talk to support
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
