'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { auth, spaces as api, type DirectorySpace } from '../../../lib/api';
import { toast } from '../../../components/Toaster';
import { matchesSpace } from '../../../lib/recent-spaces';
import { canCreateSpace, canRunSpace } from '../../../lib/space-permissions';
import { useSpace } from '../../../contexts/SpaceContext';
import { PageContainer } from '../../../components/PageContainer';
import { JoinRequestsBanner } from '../../../components/JoinRequestsBanner';
import { JoinControls } from './JoinControls';

const PAGE_SIZE = 10;

const messageOf = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message.replace(/^Error:\s*/i, '') : fallback;

function SpaceActions({
  space,
  canManage,
  canJoin,
  busy,
  isCurrent,
  onJoin,
  onAsk,
  onWithdraw,
  onLeave,
  onSwitch,
}: {
  space: DirectorySpace;
  canManage: boolean;
  canJoin: boolean;
  busy: boolean;
  isCurrent: boolean;
  onJoin: () => void;
  onAsk: () => void;
  onWithdraw: () => void;
  onLeave: () => void;
  onSwitch: () => void;
}) {
  const base = { padding: '6px 14px', fontSize: 13, fontWeight: 600, borderRadius: 6, cursor: 'pointer' } as const;
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      {canManage && (
        <Link
          href={`/spaces/${space.id}/settings`}
          style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)' }}
        >
          Settings
        </Link>
      )}
      {space.isMember && !isCurrent && (
        <button
          onClick={onSwitch}
          style={{ ...base, border: 'none', background: 'var(--color-brand-ink)', color: '#fff' }}
        >
          Switch to this Space
        </button>
      )}
      {space.isMember && (
        <button
          onClick={onLeave}
          disabled={busy}
          style={{
            ...base,
            border: '1px solid var(--color-border)',
            background: 'transparent',
            color: 'var(--color-text-secondary)',
          }}
        >
          {busy ? '…' : 'Leave'}
        </button>
      )}
      {!space.isMember && (
        <JoinControls
          space={space}
          canJoin={canJoin}
          busy={busy}
          onJoin={onJoin}
          onAsk={onAsk}
          onWithdraw={onWithdraw}
        />
      )}
    </div>
  );
}

function rowBackground(isCurrent: boolean, isMember: boolean) {
  if (isCurrent) return 'var(--color-brand-light)';
  return isMember ? 'rgba(var(--color-brand-rgb), 0.04)' : 'var(--color-surface)';
}

function SpaceRow({
  space,
  isCurrent,
  canManage,
  canJoin,
  busy,
  onSwitch,
  onJoin,
  onAsk,
  onWithdraw,
  onLeave,
}: {
  space: DirectorySpace;
  isCurrent: boolean;
  canManage: boolean;
  canJoin: boolean;
  busy: boolean;
  onSwitch: () => void;
  onJoin: () => void;
  onAsk: () => void;
  onWithdraw: () => void;
  onLeave: () => void;
}) {
  return (
    <div
      aria-current={isCurrent ? 'true' : undefined}
      style={{
        padding: '16px 20px',
        marginBottom: 10,
        borderRadius: 10,
        border: `${isCurrent ? 2 : 1}px solid ${space.isMember ? 'var(--color-brand)' : 'var(--color-border)'}`,
        background: rowBackground(isCurrent, space.isMember),
        display: 'flex',
        alignItems: 'center',
        gap: 16,
      }}
    >
      <div style={{ flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
          <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--color-text)' }}>{space.name}</span>
          {space.isMember && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: '2px 6px',
                borderRadius: 4,
                background: 'rgba(var(--color-brand-rgb), 0.12)',
                color: 'var(--color-brand)',
              }}
            >
              {isCurrent ? 'CURRENT' : 'JOINED'}
            </span>
          )}
        </div>
        {space.description && (
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: 0 }}>{space.description}</p>
        )}
      </div>
      <SpaceActions
        space={space}
        canManage={canManage}
        canJoin={canJoin}
        busy={busy}
        isCurrent={isCurrent}
        onSwitch={onSwitch}
        onJoin={onJoin}
        onAsk={onAsk}
        onWithdraw={onWithdraw}
        onLeave={onLeave}
      />
    </div>
  );
}

function OpenFormWhenAsked({ onOpen }: { onOpen: () => void }) {
  const wanted = useSearchParams().get('new') === '1';
  const router = useRouter();
  useEffect(() => {
    if (!wanted) return;
    onOpen();
    router.replace('/spaces');
  }, [wanted, onOpen, router]);
  return null;
}

export default function SpacesDirectoryPage() {
  const [list, setList] = useState<DirectorySpace[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const { refresh, setActiveSpaceId, joinedSpaces, activeSpaceId } = useSpace();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE_SIZE);
  const [orgRole, setOrgRole] = useState<string | null>(null);
  const [error, setError] = useState('');
  const canCreate = canCreateSpace(orgRole, joinedSpaces);

  // create form
  const [showCreate, setShowCreate] = useState(false);
  const openForm = useCallback(() => setShowCreate(true), []);
  const [createName, setCreateName] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);

  const load = async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const { spaces } = await api.directory();
      setList(spaces);
    } catch {
      setError('Could not load all the Spaces. Please refresh the page.');
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
    auth
      .me()
      .then((r) => setOrgRole(r.orgRole))
      .catch(() => {});
  }, []);

  const join = async (id: string) => {
    setBusy(id);
    setError('');
    try {
      await api.join(id);
      await Promise.all([load(), refresh()]);
      setActiveSpaceId(id);
    } catch (err) {
      setError(messageOf(err, 'Could not join this space.'));
    }
    setBusy(null);
  };

  const ask = async (id: string) => {
    setBusy(id);
    setError('');
    try {
      await api.askToJoin(id);
      await load(false);
    } catch (err) {
      setError(messageOf(err, 'Could not send your request. Please try again.'));
    }
    setBusy(null);
  };

  const withdraw = async (id: string) => {
    setBusy(id);
    setError('');
    try {
      await api.withdrawRequest(id);
      await load(false);
    } catch (err) {
      setError(messageOf(err, 'Could not withdraw your request. Please try again.'));
    }
    setBusy(null);
  };

  const leave = async (id: string) => {
    setBusy(id);
    setError('');
    try {
      await api.leave(id);
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setError(messageOf(err, 'Could not leave this space.'));
    }
    setBusy(null);
  };

  const switchTo = (space: DirectorySpace) => {
    setActiveSpaceId(space.id);
    toast.success(`Now in ${space.name}`);
    router.push('/dashboard');
  };

  const matching = list
    .filter((s) => matchesSpace(s, query))
    .sort((a, b) => Number(b.id === activeSpaceId) - Number(a.id === activeSpaceId));

  const handleCreate = async () => {
    if (!createName.trim()) return;
    setCreating(true);
    setCreateError('');
    try {
      const trimmedDesc = createDesc.trim();
      const { space } = await api.create({
        name: createName.trim(),
        ...(trimmedDesc ? { description: trimmedDesc } : {}),
      });
      await Promise.all([load(), refresh()]);
      setActiveSpaceId(space.id);
      setShowCreate(false);
      setCreateName('');
      setCreateDesc('');
    } catch (err) {
      setCreateError(messageOf(err, 'Failed to create space'));
    }
    setCreating(false);
  };

  return (
    <PageContainer>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 6 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, color: 'var(--color-text)' }}>Spaces</h1>
        {canCreate && (
          <button
            onClick={() => {
              setShowCreate((v) => !v);
              setCreateError('');
            }}
            style={{
              padding: '8px 16px',
              borderRadius: 6,
              border: 'none',
              background: 'var(--color-brand-ink)',
              color: '#fff',
              fontWeight: 600,
              fontSize: 13,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {showCreate ? 'Cancel' : '+ New Space'}
          </button>
        )}
      </div>
      <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', margin: '0 0 20px' }}>
        A Space keeps one team's channels, messages and members apart from another's. Join the ones relevant to your
        work.
      </p>
      <JoinRequestsBanner />

      <Suspense fallback={null}>
        <OpenFormWhenAsked onOpen={openForm} />
      </Suspense>
      <input
        type="search"
        aria-label="Search Spaces"
        placeholder="Search Spaces"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setShown(PAGE_SIZE);
        }}
        style={{
          width: '100%',
          padding: '8px 12px',
          borderRadius: 6,
          border: '1px solid var(--color-border)',
          background: 'var(--color-surface)',
          color: 'var(--color-text)',
          fontSize: 14,
          marginBottom: 16,
          boxSizing: 'border-box',
        }}
      />

      {error && (
        <p role="alert" style={{ fontSize: 13, color: '#F87171', margin: '0 0 14px' }}>
          {error}
        </p>
      )}

      {canCreate && showCreate && (
        <div
          style={{
            padding: '20px',
            marginBottom: 16,
            borderRadius: 10,
            border: '1px solid var(--color-border)',
            background: 'var(--color-surface)',
          }}
        >
          <p style={{ fontWeight: 700, fontSize: 14, margin: '0 0 12px', color: 'var(--color-text)' }}>New space</p>
          <input
            placeholder="Space name"
            value={createName}
            onChange={(e) => setCreateName(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: 6,
              border: '1px solid var(--color-border)',
              background: 'var(--color-input-bg, var(--color-surface))',
              color: 'var(--color-text)',
              fontSize: 14,
              marginBottom: 8,
              boxSizing: 'border-box',
            }}
          />
          <input
            placeholder="Description (optional) — helps teammates know what this space is for"
            value={createDesc}
            onChange={(e) => setCreateDesc(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: 6,
              border: '1px solid var(--color-border)',
              background: 'var(--color-input-bg, var(--color-surface))',
              color: 'var(--color-text)',
              fontSize: 14,
              marginBottom: 8,
              boxSizing: 'border-box',
            }}
          />
          {createError && <p style={{ color: '#e53e3e', fontSize: 13, margin: '0 0 8px' }}>{createError}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => void handleCreate()}
              disabled={creating || !createName.trim()}
              style={{
                padding: '7px 16px',
                borderRadius: 6,
                border: 'none',
                background: 'var(--color-brand-ink)',
                color: '#fff',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
                opacity: creating || !createName.trim() ? 0.6 : 1,
              }}
            >
              {creating ? 'Creating…' : 'Create space'}
            </button>
            <button
              onClick={() => {
                setShowCreate(false);
                setCreateError('');
                setCreateName('');
                setCreateDesc('');
              }}
              style={{
                padding: '7px 16px',
                borderRadius: 6,
                border: '1px solid var(--color-border)',
                background: 'transparent',
                color: 'var(--color-text-secondary)',
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {loading && <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>Loading…</p>}

      {!loading &&
        matching
          .slice(0, shown)
          .map((s) => (
            <SpaceRow
              key={s.id}
              space={s}
              isCurrent={s.id === activeSpaceId}
              canManage={canRunSpace(orgRole, s.myRole)}
              canJoin={s.openToJoin || orgRole === 'org_owner'}
              busy={busy === s.id}
              onSwitch={() => switchTo(s)}
              onJoin={() => void join(s.id)}
              onAsk={() => void ask(s.id)}
              onWithdraw={() => void withdraw(s.id)}
              onLeave={() => void leave(s.id)}
            />
          ))}

      {!loading && matching.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE_SIZE)}
          style={{
            padding: '8px 16px',
            borderRadius: 6,
            border: '1px solid var(--color-border)',
            background: 'transparent',
            color: 'var(--color-text-secondary)',
            fontWeight: 600,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          Show more ({matching.length - shown} left)
        </button>
      )}

      {!loading && list.length > 0 && matching.length === 0 && (
        <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>No Space matches "{query}".</p>
      )}

      {!loading && list.length === 0 && (
        <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>
          No spaces yet. Create one with the button above.
        </p>
      )}
    </PageContainer>
  );
}
