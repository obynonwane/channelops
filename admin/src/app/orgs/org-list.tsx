'use client';

import { Card, EmptyState, Pill, Table, TextBox } from '@/components/ui';
import { ShowMore } from '@/components/ShowMore';
import type { usePagedFetch } from '@/lib/use-paged-fetch';
import { planOf, type Org } from './types';

function StatusPill({ org }: { org: Org }) {
  if (org.suspendedAt) return <Pill tone="bad">Suspended</Pill>;
  if (org.emergencyStopActive) return <Pill tone="bad">Sends stopped</Pill>;
  if (org.trialPausedAt) return <Pill tone="warn">Trial paused</Pill>;
  return <Pill tone="good">Active</Pill>;
}

function OrgRow({ org, selected, onOpen }: { org: Org; selected: boolean; onOpen: (id: string) => void }) {
  const plan = planOf(org.plan);
  return (
    <tr className={`ui-tr ui-clickrow${selected ? ' ui-selected' : ''}`} onClick={() => onOpen(org.id)}>
      <td>
        <div style={{ fontWeight: 600 }}>{org.name}</div>
        <div className="ui-sub">/{org.slug}</div>
      </td>
      <td>
        <Pill tone={plan.tone}>{plan.label}</Pill>
      </td>
      <td className="ui-num">{org.trialEndsAt ? new Date(org.trialEndsAt).toLocaleDateString() : '—'}</td>
      <td>
        <StatusPill org={org} />
      </td>
    </tr>
  );
}

type Props = {
  orgs: Org[];
  list: ReturnType<typeof usePagedFetch<Org>>;
  search: string;
  onSearch: (v: string) => void;
  applied: string;
  selectedId: string | null;
  onOpen: (id: string) => void;
};

export function OrgList({ orgs, list, search, onSearch, applied, selectedId, onOpen }: Props) {
  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <TextBox
          className="ui-search"
          type="search"
          placeholder="Search by name or slug…"
          aria-label="Search organisations"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
      </div>
      <Card>
        {orgs.length > 0 && (
          <Table headers={['Organisation', 'Plan', 'Trial ends', 'Status']}>
            {orgs.map((o) => (
              <OrgRow key={o.id} org={o} selected={selectedId === o.id} onOpen={onOpen} />
            ))}
          </Table>
        )}
        {orgs.length === 0 && (
          <EmptyState
            title={list.loading ? 'Loading…' : applied ? 'No organisation matches that search' : 'No organisations yet'}
          >
            {applied ? 'Try a shorter name or the slug.' : undefined}
          </EmptyState>
        )}
      </Card>
      <ShowMore
        shown={orgs.length}
        total={list.total}
        hasMore={list.hasMore}
        loading={list.loadingMore}
        onMore={() => void list.loadMore()}
      />
    </div>
  );
}
