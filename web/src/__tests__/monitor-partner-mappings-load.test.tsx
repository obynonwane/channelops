import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'mon-1' }) }));
vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ activeSpaceId: 'space-a' }) }));

import Page from '../app/(app)/settings/endpoint-monitors/[id]/partner-mappings/page';

const json = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

describe('endpoint monitor partner mappings: partner list', () => {
  const calls: string[] = [];
  beforeEach(() => {
    calls.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        calls.push(url);
        if (url.includes('/partner-mappings')) return json({ mappings: [] });
        if (url.includes('cursor=next-1')) return json({ partners: [{ id: 'p2', name: 'Second' }], nextCursor: null });
        return json({ partners: [{ id: 'p1', name: 'First' }], nextCursor: 'next-1' });
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('asks for the active Space, at most 100 at a time, and reads every page', async () => {
    render(<Page />);
    await waitFor(() => expect(calls.filter((u) => u.includes('/api/partners')).length).toBe(2));
    const partnerCalls = calls.filter((u) => u.includes('/api/partners'));
    for (const u of partnerCalls) {
      const q = new URL(u).searchParams;
      expect(q.get('spaceId')).toBe('space-a');
      expect(Number(q.get('limit'))).toBeLessThanOrEqual(100);
    }
  });
});
