'use client';

type Audience = { id: string; name: string };
type SummaryChannel = {
  id: string;
  name: string;
  platform: string;
  workspaceName?: string | null;
  audiences: Audience[];
};

type Props = {
  mode: 'all' | 'audiences' | 'channels';
  audienceIds: string[];
  count: number;
  channels: SummaryChannel[];
};

const PLATFORM_NAMES: Record<string, string> = {
  whatsapp: 'WhatsApp',
  google_chat: 'Google Chat',
  rocketchat: 'Rocket.Chat',
  sms: 'SMS',
  line: 'LINE',
};
const platformName = (p: string) => PLATFORM_NAMES[p] ?? p.charAt(0).toUpperCase() + p.slice(1);

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function sentence({ mode, audienceIds, count, channels }: Props): string {
  const noun = count === 1 ? 'channel' : 'channels';
  if (mode === 'all') return `Sending to all ${count} ${noun} in this Space`;
  if (mode === 'channels') return `Sending to ${count} ${noun} you picked`;
  const names = new Map<string, string>();
  for (const ch of channels) for (const a of ch.audiences) if (audienceIds.includes(a.id)) names.set(a.id, a.name);
  return `Sending to ${count} ${noun} in ${joinNames([...names.values()])}`;
}

export default function RecipientSummary(props: Props) {
  if (props.count === 0) return <p className="text-sm text-red-600">No channel is chosen yet.</p>;
  return (
    <div className="text-sm">
      <p className="font-medium">{sentence(props)}</p>
      <details className="mt-2">
        <summary className="cursor-pointer text-slate-600">Show the channels</summary>
        <ul className="mt-2 space-y-1">
          {props.channels.map((ch) => (
            <li key={ch.id} className="flex justify-between gap-4">
              <span>{ch.name}</span>
              <span className="text-slate-500">
                {platformName(ch.platform)}
                {ch.workspaceName ? ` · ${ch.workspaceName}` : ''}
              </span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
