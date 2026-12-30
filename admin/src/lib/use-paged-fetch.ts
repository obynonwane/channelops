'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { adminFetch } from './admin-fetch';

const PAGE_SIZE = 50;

type PageAnswer = { nextCursor?: string | null; total?: number } & Record<string, unknown>;

/** Reads a staff list one page at a time. A null path reads nothing; a new path starts again from the first page. */
export function usePagedFetch<T>(path: string | null, itemsKey: string) {
  const [rows, setRows] = useState<T[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const latest = useRef(0);

  const read = useCallback(
    (after: string | null) => {
      const joiner = path?.includes('?') ? '&' : '?';
      const next = after ? `&cursor=${encodeURIComponent(after)}` : '';
      return adminFetch<PageAnswer>(`${path ?? ''}${joiner}limit=${PAGE_SIZE}${next}`);
    },
    [path],
  );

  useEffect(() => {
    const mine = ++latest.current;
    setRows([]);
    setTotal(null);
    setCursor(null);
    setError('');
    if (path === null) {
      setLoading(false);
      return;
    }
    setLoading(true);
    read(null)
      .then((d) => {
        if (mine !== latest.current) return;
        setRows((d[itemsKey] as T[] | undefined) ?? []);
        setTotal(d.total ?? null);
        setCursor(d.nextCursor ?? null);
        setLoadedOnce(true);
      })
      .catch((e) => mine === latest.current && setError(String(e)))
      .finally(() => mine === latest.current && setLoading(false));
  }, [path, itemsKey, read, reloadKey]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    const mine = latest.current;
    setLoadingMore(true);
    setError('');
    try {
      const d = await read(cursor);
      if (mine !== latest.current) return;
      setRows((prev) => [...prev, ...((d[itemsKey] as T[] | undefined) ?? [])]);
      setCursor(d.nextCursor ?? null);
    } catch (e) {
      if (mine === latest.current) setError(String(e));
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore, read, itemsKey]);

  const reload = useCallback(() => setReloadKey((n) => n + 1), []);

  return { rows, setRows, total, loading, loadedOnce, loadingMore, error, hasMore: cursor !== null, loadMore, reload };
}
