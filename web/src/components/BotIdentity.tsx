import type { BotConnection } from '../lib/connections-api';

const PILLS = {
  ready: { text: '', bg: 'var(--color-success-light)', fg: 'var(--color-success)' },
  waiting: { text: 'Not installed yet', bg: 'var(--color-warning-light)', fg: 'var(--color-warning)' },
  managed: { text: 'Set up by ChannelOps', bg: 'var(--color-brand-light)', fg: 'var(--color-brand)' },
  shared: { text: 'Shared ChannelOps bot', bg: 'var(--color-surface-subtle)', fg: 'var(--color-text-secondary)' },
} as const;

function Pill({ kind, text }: { kind: keyof typeof PILLS; text?: string }) {
  const p = PILLS[kind];
  return (
    <span
      className="text-xs font-medium"
      style={{ background: p.bg, color: p.fg, borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' }}
    >
      {text ?? p.text}
    </span>
  );
}

function Avatar({ bot }: { bot: BotConnection }) {
  const name = bot.look.displayName || bot.name;
  const common = { width: 40, height: 40, borderRadius: 999, flexShrink: 0 } as const;
  if (bot.look.logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element -- a customer's own picture from any host
    return <img src={bot.look.logoUrl} alt="" style={{ ...common, objectFit: 'cover' }} />;
  }
  return (
    <span
      aria-hidden
      className="flex items-center justify-center font-semibold"
      style={{ ...common, background: 'var(--color-brand-light)', color: 'var(--color-brand)' }}
    >
      {name.replace(/^@/, '').charAt(0).toUpperCase()}
    </span>
  );
}

function StatusPills({ bot }: { bot: BotConnection }) {
  return (
    <>
      {bot.shared && <Pill kind="shared" />}
      {bot.managedByChannelOps && <Pill kind="managed" />}
      {bot.status === 'pending' && <Pill kind="waiting" />}
      {bot.status === 'active' && !bot.shared && <Pill kind="ready" text="Ready" />}
      {bot.status !== 'active' && bot.status !== 'pending' && <Pill kind="waiting" text="Needs attention" />}
    </>
  );
}

/** The picture, name, status and one quiet line about a bot or app. */
export default function BotIdentity({ bot, count }: { bot: BotConnection; count: string }) {
  const title = bot.look.displayName || bot.name;
  return (
    <div className="flex items-center gap-3 min-w-0">
      <Avatar bot={bot} />
      <div className="min-w-0">
        <p className="font-semibold text-sm flex items-center gap-2 flex-wrap">
          <span className="truncate">{title}</span>
          <StatusPills bot={bot} />
        </p>
        <p className="text-xs truncate" style={{ color: 'var(--color-text-secondary)' }}>
          {[bot.name !== title ? bot.name : '', count].filter(Boolean).join(' · ')}
          {bot.look.description ? ` · ${bot.look.description}` : ''}
        </p>
      </div>
    </div>
  );
}
