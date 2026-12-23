'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type PagedResult<T> = { items: T[]; nextCursor: string | null; total?: number | undefined };

/**
 * Reads a list one page at a time. A new `key` (the search and filters, as text) starts again from the first page, and an
 * answer for an old key is ignored. `total` comes from the first page.
 */
export function usePagedList<T>(
  fetchPage: (cursor: string | undefined) => Promise<PagedResult<T>>,
  key: string,
  enabled = true,
) {
  const [rows, setRows] = useState<T[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = useRef(0);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const rowsRef = useRef<T[]>([]);
  rowsRef.current = rows;
  const countRef = useRef(0);
  countRef.current = rows.length;

  const load = useCallback(async (cursor: string | undefined) => {
    const mine = ++run.current;
    const more = cursor !== undefined;
    setFailed(false);
    if (more) setLoadingMore(true);
    else setLoading(true);
    try {
      const page = await fetchRef.current(cursor);
      if (mine !== run.current) return;
      setRows((old) => (more ? [...old, ...page.items] : page.items));
      if (!more) setTotal(page.total ?? page.items.length);
      setNext(page.nextCursor);
    } catch {
      if (mine === run.current) setFailed(true);
    } finally {
      if (mine === run.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    const mine = ++run.current;
    setLoadingMore(false);
    const wanted = Math.max(countRef.current, 1);
    try {
      const items: T[] = [];
      let cursor: string | undefined;
      let last: PagedResult<T> | undefined;
      let firstTotal: number | undefined;
      do {
        last = await fetchRef.current(cursor);
        if (mine !== run.current) return;
        if (cursor === undefined) firstTotal = last.total;
        items.push(...last.items);
        cursor = last.nextCursor ?? undefined;
      } while (cursor && items.length < wanted);
      setRows(items);
      setTotal(firstTotal ?? items.length);
      setNext(last.nextCursor);
      setFailed(false);
    } catch {
      if (mine === run.current) setFailed(true);
    }
  }, []);

  const removeWhere = useCallback((gone: (row: T) => boolean) => {
    const kept = rowsRef.current.filter((row) => !gone(row));
    const removed = rowsRef.current.length - kept.length;
    rowsRef.current = kept;
    setRows(kept);
    setTotal((t) => (t === null ? t : Math.max(0, t - removed)));
  }, []);

  useEffect(() => {
    if (!enabled) return;
    setRows([]);
    setTotal(null);
    setNext(null);
    void load(undefined);
  }, [key, enabled, load]);

  return {
    rows,
    total,
    loading,
    loadingMore,
    failed,
    hasMore: next !== null,
    refresh,
    removeWhere,
    loadMore: () => (next ? load(next) : Promise.resolve()),
    retry: () => load(failed && next && rows.length > 0 ? next : undefined),
  };
}
