'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { auth, spaces as api, type DirectorySpace } from '../../lib/api';
import { rememberActiveSpace } from '../../lib/recent-spaces';

type Loaded = { spaces: DirectorySpace[]; orgRole: string | null };

export function useChooseSpace() {
  const router = useRouter();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [{ spaces }, me] = await Promise.all([api.directory(), auth.me()]);
    return { spaces, orgRole: me.orgRole, chosen: me.spaceChosen === true };
  }, []);

  const setRequest = (spaceId: string, myRequest: DirectorySpace['myRequest']) =>
    setData((d) => d && { ...d, spaces: d.spaces.map((s) => (s.id === spaceId ? { ...s, myRequest } : s)) });

  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      const s = await auth.session();
      if (!s?.user) return router.replace('/sign-in');
      const loaded = await load();
      if (cancelled) return;
      if (loaded.chosen) return router.replace('/dashboard');
      setData({ spaces: loaded.spaces, orgRole: loaded.orgRole });
    };
    start().catch(() => !cancelled && setError('We could not load your Spaces. Please refresh the page.'));
    return () => {
      cancelled = true;
    };
  }, [router, load]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const enter = async (spaceId: string) => {
    await auth.chooseSpace(spaceId);
    rememberActiveSpace(spaceId);
    router.push('/dashboard');
  };

  const onPrimary = (space: DirectorySpace) =>
    run(async () => {
      if (space.isMember) return enter(space.id);
      if (space.openToJoin && !space.myRequest) {
        await api.join(space.id);
        return enter(space.id);
      }
      const { request } = await api.askToJoin(space.id);
      setRequest(space.id, request);
    });

  const onWithdraw = (space: DirectorySpace) =>
    run(async () => {
      await api.withdrawRequest(space.id);
      setRequest(space.id, null);
    });

  const created = useRef<string | null>(null);
  const onCreate = (name: string) =>
    run(async () => {
      created.current ??= (await api.create({ name })).space.id;
      await enter(created.current);
    });

  const onSignOut = () =>
    run(async () => {
      await auth.signOut();
      router.push('/sign-in');
    });

  return { data, error, busy, onPrimary, onWithdraw, onCreate, onSignOut };
}
