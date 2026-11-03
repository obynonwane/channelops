'use client';

import { useEffect, useState } from 'react';
import { spaces as spacesApi, audit, type SpaceMember, type AuditEntry } from '../../../lib/api';
import { useSpace } from '../../../contexts/SpaceContext';

const ROLE_COLORS: Record<string, { bg: string; color: string }> = {
  space_admin:    { bg: '#fef3c7', color: '#92400e' },
  operator:       { bg: '#dbeafe', color: '#1e40af' },
  drafter:        { bg: '#f3e8ff', color: '#6b21a8' },
  viewer:         { bg: '#f1f5f9', color: '#475569' },
};

const ACTION_LABELS: Record<string, string> = {
  'announcement.created':   'Created an announcement',
  'announcement.updated':   'Updated an announcement',
  'announcement.submitted': 'Submitted announcement for send',
  'announcement.approved':  'Approved an announcement',
  'announcement.rejected':  'Rejected an announcement',
  'announcement.cancelled': 'Cancelled an announcement',
  'partner.created':        'Added a partner',
  'partner.updated':        'Updated a partner',
  'partner.deleted':        'Removed a partner',
  'reminder.created':       'Created a reminder',
  'reminder.paused':        'Paused a reminder',
  'reminder.resumed':       'Resumed a reminder',
  'reminder.ended':         'Ended a reminder',
  'campaign.created':       'Created a campaign',
  'campaign.updated':       'Updated a campaign',
  'campaign.deleted':       'Deleted a campaign',
  'custom_field.created':   'Added a custom field',
  'custom_field.deleted':   'Deleted a custom field',
  'segment.created':        'Created a segment',
  'segment.deleted':        'Deleted a segment',
};

const ACTION_ICONS: Record<string, string> = {
  'announcement.created':   '📝',
  'announcement.submitted': '🚀',
  'announcement.approved':  '✅',
  'announcement.rejected':  '❌',
  'announcement.cancelled': '🚫',
  'announcement.updated':   '✏️',
  'partner.created':        '🤝',
  'partner.updated':        '✏️',
  'partner.deleted':        '🗑️',
  'reminder.created':       '⏰',
  'reminder.paused':        '⏸️',
  'reminder.resumed':       '▶️',
  'reminder.ended':         '⏹️',
  'campaign.created':       '📋',
  'campaign.updated':       '✏️',
  'campaign.deleted':       '🗑️',
  'custom_field.created':   '🔖',
  'custom_field.deleted':   '🗑️',
  'segment.created':        '🎯',
  'segment.deleted':        '🗑️',
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function avatar(name: string): string {
  return name ? name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() : '?';
}

function roleLabel(role: string): string {
  return role.replace('space_', '').replace('_', ' ');
}

export default function ActivityPage() {
  const { activeSpaceId } = useSpace();
  const [members, setMembers] = useState<SpaceMember[]>([]);
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!activeSpaceId) return;
    setLoading(true);
    setError('');
    Promise.all([
      spacesApi.members(activeSpaceId),
      audit.list({ spaceId: activeSpaceId, limit: 100 }),
    ])
      .then(([membersRes, auditRes]) => {
        setMembers(membersRes.members);
        setEntries(auditRes.entries);
      })
      .catch(() => setError('Failed to load activity data.'))
      .finally(() => setLoading(false));
  }, [activeSpaceId]);

  if (!activeSpaceId) {
    return (
      <div style={{ color: 'var(--color-text-secondary)', fontSize: 14 }}>
        Select a space to see activity.
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 860 }}>
      <div style={{ marginBottom: 32 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Activity</h1>
        <p style={{ margin: '6px 0 0', color: 'var(--color-text-secondary)', fontSize: 14 }}>
          See who&apos;s in this space and what they&apos;ve been working on.
        </p>
      </div>

      {error && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '12px 16px', color: '#dc2626', fontSize: 13, marginBottom: 24 }}>
          {error}
        </div>
      )}

      {/* Members section */}
      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--color-text-secondary)', margin: '0 0 12px' }}>
          Members in this space
        </h2>
        {loading ? (
          <div style={{ display: 'flex', gap: 8 }}>
            {[1, 2, 3].map(i => (
              <div key={i} style={{ width: 180, height: 72, background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, animation: 'pulse 1.5s infinite' }} />
            ))}
          </div>
        ) : members.length === 0 ? (
          <p style={{ color: 'var(--color-text-secondary)', fontSize: 14, margin: 0 }}>No members found for this space.</p>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {members.map(m => {
              const roleStyle = ROLE_COLORS[m.role] ?? { bg: '#f1f5f9', color: '#475569' };
              return (
                <div key={m.userId} style={{
                  background: 'var(--color-surface)', border: '1px solid var(--color-border)',
                  borderRadius: 10, padding: '12px 16px',
                  display: 'flex', alignItems: 'center', gap: 12, minWidth: 200,
                }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: '50%',
                    background: '#C84000', color: '#fff',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 13, fontWeight: 700, flexShrink: 0,
                  }}>
                    {avatar(m.name)}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--color-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {m.name || m.email}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
                      <span style={{
                        fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 20,
                        background: roleStyle.bg, color: roleStyle.color, textTransform: 'capitalize',
                      }}>
                        {roleLabel(m.role)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Activity feed */}
      <section>
        <h2 style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--color-text-secondary)', margin: '0 0 12px' }}>
          Recent activity
        </h2>
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} style={{ height: 52, background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, animation: 'pulse 1.5s infinite' }} />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div style={{
            border: '1px dashed var(--color-border)', borderRadius: 12,
            padding: '3rem', textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 14,
          }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>📋</div>
            <div style={{ fontWeight: 600, color: 'var(--color-text)', marginBottom: 6 }}>No activity yet</div>
            <div>Actions taken by team members in this space will appear here.</div>
          </div>
        ) : (
          <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, overflow: 'hidden' }}>
            {entries.map((entry, i) => {
              const meta = entry.metadata as Record<string, unknown> | null;
              const label = ACTION_LABELS[entry.action] ?? entry.action.replace('.', ' ');
              const icon = ACTION_ICONS[entry.action] ?? '•';
              const targetName = (meta?.name ?? meta?.title ?? meta?.label ?? '') as string;

              return (
                <div key={entry.id} style={{
                  display: 'flex', alignItems: 'flex-start', gap: 14,
                  padding: '12px 18px',
                  borderBottom: i < entries.length - 1 ? '1px solid var(--color-border)' : 'none',
                }}>
                  {/* Icon */}
                  <div style={{
                    width: 32, height: 32, borderRadius: '50%',
                    background: 'var(--color-bg)', border: '1px solid var(--color-border)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 14, flexShrink: 0, marginTop: 2,
                  }}>
                    {icon}
                  </div>

                  {/* Content */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, color: 'var(--color-text)', lineHeight: 1.5 }}>
                      <span style={{ fontWeight: 600 }}>{entry.actorName || entry.actorEmail || 'Someone'}</span>
                      {' '}{label}
                      {targetName && (
                        <span style={{ color: 'var(--color-text-secondary)' }}> — <em style={{ fontStyle: 'normal', fontWeight: 500 }}>{String(targetName)}</em></span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 2 }}>
                      {timeAgo(entry.createdAt)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <style>{`@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.5} }`}</style>
    </div>
  );
}
