import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const list = vi.fn();
const create = vi.fn();

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  announcementTemplates: { list: (...a: unknown[]) => list(...a), create: (...a: unknown[]) => create(...a) },
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ activeSpaceId: 'space-1', activeSpace: { name: 'Main' }, joinedSpaces: [] }),
}));

import TemplatesPage from '../app/(app)/announcements/templates/page';

const template = (id: string, shared: boolean) => ({
  id,
  name: `Template ${id}`,
  category: null,
  description: null,
  source: 'Hello',
  visibility: 'org',
  spaceId: shared ? null : 'space-1',
  shared,
  createdBy: 'u1',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
});

beforeEach(() => {
  list.mockReset();
  create.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

describe('templates per Space', () => {
  it('says whether a template is this Space’s or shared with every Space', async () => {
    list.mockResolvedValue({ templates: [template('a', false), template('b', true)], nextCursor: null, total: 2 });
    render(<TemplatesPage />);
    expect(await screen.findByText('This Space')).toBeTruthy();
    expect(screen.getByText('Every Space')).toBeTruthy();
  });

  it('saves for this Space unless “Share with every Space” is ticked', async () => {
    list.mockResolvedValue({ templates: [], nextCursor: null, total: 0 });
    render(<TemplatesPage />);
    fireEvent.click((await screen.findAllByRole('button', { name: /new template/i }))[0]!);
    fireEvent.change(screen.getByPlaceholderText('Quarterly update'), { target: { value: 'Welcome' } });
    fireEvent.change(screen.getByPlaceholderText(/Write your template/), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByLabelText('Share with every Space'));
    fireEvent.click(screen.getByRole('button', { name: /create template/i }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Welcome', shared: true })),
    );
  });
});
