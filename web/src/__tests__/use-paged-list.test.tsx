import { StrictMode } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { usePagedList, type PagedResult } from '../lib/use-paged-list';

const page = (ids: string[], nextCursor: string | null, total?: number): PagedResult<string> => ({
  items: ids,
  nextCursor,
  total,
});

describe('usePagedList', () => {
  it('loads the first page, then adds the next one on request', async () => {
    const fetchPage = vi.fn(async (cursor?: string) => (cursor ? page(['c', 'd'], null) : page(['a', 'b'], 'next', 4)));
    const { result } = renderHook(() => usePagedList(fetchPage, 'k'));
    await waitFor(() => expect(result.current.rows).toEqual(['a', 'b']));
    expect(result.current.total).toBe(4);
    expect(result.current.hasMore).toBe(true);
    await act(() => result.current.loadMore());
    expect(result.current.rows).toEqual(['a', 'b', 'c', 'd']);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.total).toBe(4);
  });

  it('starts again from the first page when the key changes', async () => {
    const fetchPage = vi.fn(async () => page(['x'], null, 1));
    const { result, rerender } = renderHook(({ k }) => usePagedList(fetchPage, k), { initialProps: { k: 'one' } });
    await waitFor(() => expect(result.current.rows).toEqual(['x']));
    rerender({ k: 'two' });
    await waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(2));
    expect(fetchPage).toHaveBeenLastCalledWith(undefined);
  });

  it('ignores a late answer for an old key', async () => {
    let releaseOld: (value: PagedResult<string>) => void = () => {};
    const fetchPage = vi
      .fn<(cursor?: string) => Promise<PagedResult<string>>>()
      .mockImplementationOnce(() => new Promise((resolve) => (releaseOld = resolve)))
      .mockImplementationOnce(async () => page(['new'], null, 1));
    const { result, rerender } = renderHook(({ k }) => usePagedList(fetchPage, k), { initialProps: { k: 'old' } });
    rerender({ k: 'new' });
    await waitFor(() => expect(result.current.rows).toEqual(['new']));
    await act(async () => releaseOld(page(['old'], null, 1)));
    expect(result.current.rows).toEqual(['new']);
  });

  it('reports a failure, keeps what was loaded, and tries the same page again', async () => {
    const fetchPage = vi
      .fn<(cursor?: string) => Promise<PagedResult<string>>>()
      .mockResolvedValueOnce(page(['a'], 'next', 2))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(page(['b'], null));
    const { result } = renderHook(() => usePagedList(fetchPage, 'k'));
    await waitFor(() => expect(result.current.rows).toEqual(['a']));
    await act(() => result.current.loadMore());
    expect(result.current.failed).toBe(true);
    expect(result.current.rows).toEqual(['a']);
    await act(() => result.current.retry());
    expect(result.current.failed).toBe(false);
    expect(result.current.rows).toEqual(['a', 'b']);
  });

  it('does not read while disabled and still counts as loading, so no empty message flashes', () => {
    const fetchPage = vi.fn(async () => page([], null, 0));
    const { result } = renderHook(() => usePagedList(fetchPage, 'k', false));
    expect(fetchPage).not.toHaveBeenCalled();
    expect(result.current.loading).toBe(true);
  });
});

describe('usePagedList refresh', () => {
  it('reads the pages already shown again without clearing them, and keeps the total', async () => {
    let version = 'old';
    const fetchPage = vi.fn(async (cursor?: string) =>
      cursor ? page([`${version}-c`, `${version}-d`], null) : page([`${version}-a`, `${version}-b`], 'next', 4),
    );
    const { result } = renderHook(() => usePagedList(fetchPage, 'k'));
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    await act(() => result.current.loadMore());
    expect(result.current.rows).toHaveLength(4);
    version = 'new';
    await act(() => result.current.refresh());
    expect(result.current.rows).toEqual(['new-a', 'new-b', 'new-c', 'new-d']);
    expect(result.current.total).toBe(4);
    expect(result.current.hasMore).toBe(false);
  });

  it('drops the old total when the key changes and the new first page fails', async () => {
    const fetchPage = vi.fn(async (_cursor?: string) => page(['x'], null, 9));
    const { result, rerender } = renderHook(({ k }) => usePagedList(fetchPage, k), { initialProps: { k: 'one' } });
    await waitFor(() => expect(result.current.total).toBe(9));
    fetchPage.mockRejectedValueOnce(new Error('network'));
    rerender({ k: 'two' });
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.total).toBeNull();
  });
});

describe('usePagedList after a change', () => {
  it('can load more again after a refresh interrupts a load', async () => {
    let release: (p: PagedResult<string>) => void = () => {};
    const fetchPage = vi.fn((cursor?: string) =>
      cursor === 'n1'
        ? new Promise<PagedResult<string>>((resolve) => {
            release = resolve;
          })
        : Promise.resolve(page(['a'], 'n1', 5)),
    );
    const { result } = renderHook(() => usePagedList(fetchPage, 'k'));
    await waitFor(() => expect(result.current.rows).toEqual(['a']));
    void act(() => {
      void result.current.loadMore();
    });
    await waitFor(() => expect(result.current.loadingMore).toBe(true));
    fetchPage.mockImplementation(() => Promise.resolve(page(['a', 'b'], 'n2', 5)));
    await act(() => result.current.refresh());
    expect(result.current.loadingMore).toBe(false);
    release(page(['z'], null));
  });

  it('drops a row and lowers the total without asking the server', async () => {
    const fetchPage = vi.fn(async () => page(['a', 'b', 'c'], null, 3));
    const { result } = renderHook(() => usePagedList(fetchPage, 'k'));
    await waitFor(() => expect(result.current.rows).toHaveLength(3));
    act(() => result.current.removeWhere((row) => row === 'b'));
    expect(result.current.rows).toEqual(['a', 'c']);
    expect(result.current.total).toBe(2);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('lowers the total once per removed row when React runs updaters twice', async () => {
    const fetchPage = vi.fn(async () => page(['a', 'b', 'c'], null, 3));
    const { result } = renderHook(() => usePagedList(fetchPage, 'k'), { wrapper: StrictMode });
    await waitFor(() => expect(result.current.rows).toHaveLength(3));
    act(() => result.current.removeWhere((row) => row === 'b'));
    expect(result.current.total).toBe(2);
  });
});
