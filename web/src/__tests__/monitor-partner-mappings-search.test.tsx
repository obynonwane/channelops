import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, screen, fireEvent } from '@testing-library/react';

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'mon-1' }) }));
vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ({ activeSpaceId: 'space-other' }) }));

import Page from '../app/(app)/settings/endpoint-monitors/[id]/partner-mappings/page';

const json = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

const mapping = { id: 'm1', arrayPath: 'services', idField: 'id', fieldValue: 'pay', partnerId: 'p-mapped' };

describe('endpoint monitor partner mappings: choosing a partner', () => {
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  beforeEach(() => {
    calls.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: { method?: string; body?: string }) => {
        calls.push({ url, method: init?.method ?? 'GET', body: init?.body });
        if (url.includes('/partner-mappings') && init?.method === 'POST') return json({ mapping });
        if (url.includes('/partner-mappings')) return json({ mappings: [mapping] });
        if (url.includes('/api/endpoint-monitors/')) return json({ monitor: { spaceId: 'space-a' } });
        if (url.includes('/api/partners/p-mapped')) return json({ partner: { id: 'p-mapped', name: 'Mapped Co' } });
        const params = new URL(url).searchParams;
        const q = params.get('q');
        return json({
          partners: q ? [{ id: 'p-alpha', name: 'Alpha Co' }] : [{ id: 'p-first', name: 'First Co' }],
          nextCursor: params.get('cursor') ? null : 'more',
        });
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const listCalls = () => calls.filter((c) => /\/api\/partners\?/.test(c.url));

  it('reads one small page of partners, never all of them, and shows a mapped partner by name', async () => {
    render(<Page />);
    expect(await screen.findByText('Mapped Co')).toBeTruthy();
    fireEvent.click(await screen.findByText('+ Add mapping'));
    await screen.findByLabelText('Partner');
    await waitFor(() => expect(listCalls().length).toBeGreaterThan(0));
    for (const c of listCalls()) {
      const q = new URL(c.url).searchParams;
      expect(q.get('spaceId')).toBe('space-a');
      expect(Number(q.get('limit'))).toBeLessThanOrEqual(20);
      expect(q.get('cursor')).toBeNull();
    }
  });

  it('searches by what is typed and saves the partner that is clicked', async () => {
    render(<Page />);
    fireEvent.click(await screen.findByText('+ Add mapping'));
    fireEvent.change(screen.getByPlaceholderText('e.g. services'), { target: { value: 'services' } });
    fireEvent.change(screen.getByPlaceholderText('e.g. service'), { target: { value: 'id' } });
    fireEvent.change(screen.getByPlaceholderText('e.g. payments'), { target: { value: 'pay' } });
    fireEvent.change(await screen.findByLabelText('Partner'), { target: { value: 'Alp' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Alpha Co' }));
    expect(listCalls().some((c) => new URL(c.url).searchParams.get('q') === 'Alp')).toBe(true);
    fireEvent.click(screen.getByText('Save mapping'));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === 'POST')?.body ?? '{}')).toMatchObject({ partnerId: 'p-alpha' });
  });
});
