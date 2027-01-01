'use client';

import { useState, type ReactNode } from 'react';
import type { Channel } from '../lib/api';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../lib/platform';
import { canRemoveChannel, removeChannelOf } from '../lib/remove-channel';
import ChannelAudiences from './ChannelAudiences';
import { ChannelEnvControl } from './ChannelEnvControl';
import ChannelStatus from './ChannelStatus';
import { RemoveControl } from './ConnectionChannels';
import ManageMenu, { type ManageItem } from './ManageMenu';
import { SharedTag } from './SharedTag';
import { workspaceOf } from './PlatformWithWorkspace';

const cell = { padding: '8px 16px' } as const;

type Props = {
  channel: Channel;
  canRun: boolean;
  isOrgAdmin: boolean;
  repliesBusy: boolean;
  badge?: ReactNode;
  onChanged: () => void;
  onNotice: (message: string) => void;
  onSetReplies: (next: boolean) => void;
  onPartnerKit: () => void;
};

function itemsOf(p: Props, ask: () => void, editAudiences: () => void): ManageItem[] {
  const ch = p.channel;
  const items: ManageItem[] = [{ key: 'kit', label: 'Partner kit', onSelect: p.onPartnerKit }];
  if (p.canRun) items.push({ key: 'audiences', label: 'Change audiences', onSelect: editAudiences });
  if (p.canRun && !ch.sendOnly && !p.repliesBusy) {
    items.push({
      key: 'replies',
      label: ch.monitor ? 'Stop seeing partner replies' : 'See partner replies',
      onSelect: () => p.onSetReplies(!ch.monitor),
    });
  }
  if (p.isOrgAdmin && canRemoveChannel(ch))
    items.push({ key: 'remove', label: 'Remove…', danger: true, onSelect: ask });
  return items;
}

function StatusNotes({ channel: ch }: { channel: Channel }) {
  const notes = [
    ch.sendOnly ? 'Send only' : ch.monitor ? 'Replies on' : '',
    ch.score === undefined ? '' : `Score ${ch.score}/100`,
  ].filter(Boolean);
  if (notes.length === 0) return null;
  return <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 2 }}>{notes.join(' · ')}</div>;
}

const KIND_LABELS: Record<string, string> = {
  voice: 'Voice',
  announcement: 'Announcement',
  stage: 'Stage',
  forum: 'Forum',
  media: 'Media',
};

/** "Discord · Forum · My server": the kind is named only when it is not a plain text channel. */
export function channelSubtitle(ch: Pick<Channel, 'platform' | 'workspaceName' | 'kind'>): string {
  const label = PLATFORM_LABELS[ch.platform] ?? ch.platform;
  const workspace = workspaceOf(ch.platform, ch.workspaceName);
  const kind = ch.platform === 'discord' && ch.kind ? KIND_LABELS[ch.kind] : undefined;
  return [label, kind, workspace].filter(Boolean).join(' · ');
}

function NameCell({ channel: ch }: { channel: Channel }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: PLATFORM_COLORS[ch.platform] ?? '#94A3B8',
          flexShrink: 0,
        }}
      />
      <div>
        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>{ch.name}</div>
        <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{channelSubtitle(ch)}</div>
      </div>
    </div>
  );
}

/** One channel: its name and platform, audiences, live or test, status, and a menu of actions. */
export default function ChannelRow(p: Props) {
  const ch = p.channel;
  const [removing, setRemoving] = useState(false);
  const [editingAudiences, setEditingAudiences] = useState(false);
  return (
    <>
      <tr className="table-row">
        <td style={cell}>
          <NameCell channel={ch} />
        </td>
        <td style={cell}>
          <ChannelAudiences
            channelId={ch.id}
            env={ch.env}
            audiences={ch.audiences ?? []}
            onChanged={p.onChanged}
            editing={editingAudiences}
            onDone={() => setEditingAudiences(false)}
          />
        </td>
        <td style={cell}>
          <ChannelEnvControl
            channelId={ch.id}
            env={ch.env}
            canChange={p.canRun}
            hasAudience={(ch.audiences ?? []).length > 0}
            onChanged={p.onChanged}
          />
        </td>
        <td style={cell}>
          <ChannelStatus healthStatus={ch.healthStatus} disconnectedAt={ch.disconnectedAt} />
          {ch.isShared && <SharedTag />}
          <StatusNotes channel={ch} />
        </td>
        <td style={{ ...cell, textAlign: 'right' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
            {p.badge}
            <ManageMenu
              label="Actions"
              items={itemsOf(
                p,
                () => setRemoving(true),
                () => setEditingAudiences(true),
              )}
            />
          </div>
        </td>
      </tr>
      {removing && (
        <tr>
          <td colSpan={5} style={{ ...cell, background: 'var(--color-surface-subtle)' }}>
            <RemoveControl
              channel={ch}
              startAsking
              onClose={() => setRemoving(false)}
              onRemove={async (id) => {
                const message = await removeChannelOf({ ...ch, id });
                p.onNotice(message);
                p.onChanged();
                return message;
              }}
            />
          </td>
        </tr>
      )}
    </>
  );
}
