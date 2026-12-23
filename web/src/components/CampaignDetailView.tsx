'use client';

import { useState } from 'react';
import Link from 'next/link';
import { campaigns as campaignsApi, type CampaignTotals } from '../lib/api';
import { usePagedList } from '../lib/use-paged-list';
import ShowMore from './ShowMore';

export type CampaignDetail = {
  campaign: { id: string; name: string; description: string | null; status: string };
  announcements: {
    id: string;
    announcementId: string;
    sendOrder: number;
    title: string;
    status: string;
    createdAt: string;
  }[];
  totals: CampaignTotals;
};

const label = (status: string) => status[0]!.toUpperCase() + status.slice(1);

const STATUSES = ['draft', 'active', 'completed', 'archived'] as const;

const card: React.CSSProperties = {
  background: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 8,
};

function Totals({ totals }: { totals: CampaignTotals }) {
  const tiles: [string, number][] = [
    ['Drafts', totals.draft],
    ['Scheduled', totals.scheduled],
    ['Sent', totals.sent],
  ];
  return (
    <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
      {tiles.map(([label, n]) => (
        <div key={label} style={{ ...card, padding: '10px 18px', minWidth: 110 }}>
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-text)' }}>{n}</div>
          <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{label}</div>
        </div>
      ))}
    </div>
  );
}

function AddPanel({ campaignId, onAdded, onClose }: { campaignId: string; onAdded: () => void; onClose: () => void }) {
  const paged = usePagedList(
    (cursor) =>
      campaignsApi
        .available(campaignId, { cursor })
        .then((r) => ({ items: r.announcements, nextCursor: r.nextCursor })),
    campaignId,
  );
  const [error, setError] = useState('');

  async function add(announcementId: string) {
    setError('');
    try {
      await campaignsApi.addAnnouncement(campaignId, announcementId);
      await paged.refresh();
      onAdded();
    } catch {
      setError('Could not add that announcement. Try again.');
    }
  }

  return (
    <section aria-label="Add an announcement" style={{ ...card, marginBottom: 20 }}>
      <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 14 }}>Add an announcement</strong>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Done
        </button>
      </div>
      <p style={{ margin: '0 16px 8px', fontSize: 12, color: 'var(--color-text-secondary)' }}>
        Drafts and sent announcements in this Space that are not in a campaign.
      </p>
      {error && (
        <p role="alert" style={{ margin: '0 16px 8px', fontSize: 13, color: 'var(--color-error)' }}>
          {error}
        </p>
      )}
      {!paged.loading && paged.rows.length === 0 && (
        <p style={{ margin: 0, padding: '8px 16px 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
          Nothing to add. Every draft and sent announcement in this Space is already in a campaign.
        </p>
      )}
      {paged.rows.map((a) => (
        <div
          key={a.id}
          style={{
            padding: '8px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            borderTop: '1px solid var(--color-border)',
          }}
        >
          <div style={{ flex: 1, fontSize: 13 }}>
            {a.title}
            <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--color-text-secondary)' }}>{label(a.status)}</span>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => void add(a.id)}>
            Add
          </button>
        </div>
      ))}
      <ShowMore
        shown={paged.rows.length}
        total={null}
        hasMore={paged.hasMore}
        loading={paged.loadingMore}
        failed={paged.failed}
        noun="announcements"
        onMore={paged.loadMore}
        onRetry={paged.retry}
      />
    </section>
  );
}

const iconButton: React.CSSProperties = {
  background: 'var(--color-bg)',
  border: '1px solid var(--color-border)',
  borderRadius: 4,
  width: 28,
  height: 28,
  cursor: 'pointer',
  fontSize: 13,
  color: 'var(--color-text-secondary)',
};

/** One campaign: its status, how many announcements are drafts, scheduled and sent, and the announcements in it. */
export default function CampaignDetailView({
  detail,
  onBack,
  onChanged,
}: {
  detail: CampaignDetail;
  onBack: () => void;
  onChanged: () => void;
}) {
  const { campaign, announcements, totals } = detail;
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState('');

  async function run(change: () => Promise<unknown>) {
    setProblem('');
    try {
      await change();
      onChanged();
    } catch {
      setProblem('That did not save. Try again.');
    }
  }

  function move(index: number, by: -1 | 1) {
    const arranged = [...announcements];
    const [item] = arranged.splice(index, 1);
    if (!item || index + by < 0 || index + by > arranged.length) return;
    arranged.splice(index + by, 0, item);
    const changed = arranged.flatMap((a, order) => (a.sendOrder === order ? [] : [{ a, order }]));
    void run(() =>
      Promise.all(changed.map(({ a, order }) => campaignsApi.addAnnouncement(campaign.id, a.announcementId, order))),
    );
  }

  return (
    <>
      <button type="button" className="btn btn-ghost" onClick={onBack} style={{ marginBottom: 16 }}>
        ← Back to campaigns
      </button>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-text)', margin: 0 }}>{campaign.name}</h1>
        <label style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
          Status{' '}
          <select
            aria-label="Campaign status"
            value={campaign.status}
            onChange={(e) => void run(() => campaignsApi.update(campaign.id, { status: e.target.value }))}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              border: '1px solid var(--color-border)',
              textTransform: 'capitalize',
            }}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {campaign.description && (
        <p style={{ color: 'var(--color-text-secondary)', fontSize: 14, marginBottom: 16 }}>{campaign.description}</p>
      )}
      <Totals totals={totals} />
      {problem && (
        <p role="alert" style={{ fontSize: 13, color: 'var(--color-error)' }}>
          {problem}
        </p>
      )}
      {adding && <AddPanel campaignId={campaign.id} onAdded={onChanged} onClose={() => setAdding(false)} />}

      <div style={{ ...card, overflow: 'hidden' }}>
        <div
          style={{
            padding: '1rem 1.5rem',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>Announcements ({announcements.length})</h2>
          {!adding && (
            <button type="button" className="btn btn-secondary" onClick={() => setAdding(true)}>
              Add an announcement
            </button>
          )}
        </div>
        {announcements.length === 0 && (
          <div style={{ padding: '3rem', textAlign: 'center' }}>
            <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', margin: '0 0 4px' }}>
              No announcements in this campaign yet.
            </p>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: 0 }}>
              Use Add an announcement, or choose this campaign when you write a new announcement.
            </p>
          </div>
        )}
        {announcements.map((item, i) => (
          <div
            key={item.id}
            style={{
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              borderBottom: i < announcements.length - 1 ? '1px solid var(--color-border)' : 'none',
            }}
          >
            <span style={{ width: 24, fontSize: 12, fontWeight: 700, color: 'var(--color-text-secondary)' }}>
              {i + 1}
            </span>
            <div style={{ flex: 1 }}>
              <Link
                href={`/announcements/${item.announcementId}`}
                style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}
              >
                {item.title}
              </Link>
              <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0 }}>{label(item.status)}</p>
            </div>
            <button
              type="button"
              disabled={i === 0}
              onClick={() => move(i, -1)}
              title="Move up"
              style={{ ...iconButton, opacity: i === 0 ? 0.4 : 1 }}
            >
              ↑
            </button>
            <button
              type="button"
              disabled={i === announcements.length - 1}
              onClick={() => move(i, 1)}
              title="Move down"
              style={{ ...iconButton, opacity: i === announcements.length - 1 ? 0.4 : 1 }}
            >
              ↓
            </button>
            <button
              type="button"
              onClick={() => void run(() => campaignsApi.removeAnnouncement(campaign.id, item.announcementId))}
              title="Take out of this campaign. The announcement is kept."
              aria-label={`Take ${item.title} out of this campaign`}
              style={{ ...iconButton, color: 'var(--color-error)', background: 'var(--color-error-light)' }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
