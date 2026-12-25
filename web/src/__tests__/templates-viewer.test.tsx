import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const list = vi.fn();
const me = vi.fn();
let myRole: string | null | undefined = 'space_operator';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  announcementTemplates: { list: (...a: unknown[]) => list(...a) },
  auth: { me: (...a: unknown[]) => me(...a) },
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ activeSpaceId: 'space-1', activeSpace: { name: 'Main', myRole }, joinedSpaces: [] }),
}));

import TemplatesPage from '../app/(app)/announcements/templates/page';

const template = {
  id: 'a',
  name: 'Template a',
  category: null,
  description: null,
  source: 'Hello',
  visibility: 'org',
  spaceId: 'space-1',
  shared: false,
  createdBy: 'u1',
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

beforeEach(() => {
  list.mockReset().mockResolvedValue({ templates: [template], nextCursor: null, total: 1 });
  me.mockReset().mockResolvedValue({ orgRole: null });
  myRole = 'space_operator';
});
afterEach(cleanup);

describe('templates page for a Viewer', () => {
  it('shows New, Edit and Delete to someone who may draft in the Space', async () => {
    render(<TemplatesPage />);
    expect(await screen.findByText('Template a')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /new template/i }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });

  it('hides New, Edit and Delete from a Viewer but still offers Use', async () => {
    myRole = 'space_viewer';
    render(<TemplatesPage />);
    expect(await screen.findByText('Template a')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /new template/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Use' })).toBeTruthy();
  });

  it('hides Edit and Delete on a template shared with every Space too', async () => {
    myRole = 'space_viewer';
    list.mockResolvedValue({
      templates: [{ ...template, id: 'b', name: 'Template b', spaceId: null, shared: true }],
      nextCursor: null,
      total: 1,
    });
    render(<TemplatesPage />);
    expect(await screen.findByText('Template b')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('does not hide anything when the person’s organisation role cannot be read; the server decides', async () => {
    myRole = 'space_viewer';
    me.mockRejectedValue(new Error('offline'));
    render(<TemplatesPage />);
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeTruthy();
  });

  it('keeps the buttons for an Org Admin who is only a Viewer in this Space', async () => {
    myRole = 'space_viewer';
    me.mockResolvedValue({ orgRole: 'org_admin' });
    render(<TemplatesPage />);
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeTruthy();
  });
});
