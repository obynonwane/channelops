import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const setActiveSpaceId = vi.fn();
let ctx: { activeSpaceId: string | null; joinedSpaces: unknown[] };

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('../contexts/SpaceContext', () => ({
  useSpace: () => ({ ...ctx, setActiveSpaceId }),
}));

import { SpaceStrip } from '../components/SpaceStrip';
import { canCreateSpace } from '../lib/space-permissions';

const space = (id: string, name: string, myRole = 'space_operator') => ({ id, name, myRole });
const spaces = [space('s1', 'Engineering'), space('s2', 'Operations'), space('s3', 'Product')];

beforeEach(() => {
  vi.resetAllMocks();
  ctx = { activeSpaceId: 's2', joinedSpaces: spaces };
});

describe('canCreateSpace', () => {
  it('is true for org owners and admins, and for anyone who can send in a Space', () => {
    expect(canCreateSpace('org_owner', [])).toBe(true);
    expect(canCreateSpace('org_admin', [])).toBe(true);
    expect(canCreateSpace(null, [space('s1', 'A', 'space_operator')])).toBe(true);
    expect(canCreateSpace(null, [space('s1', 'A', 'space_admin')])).toBe(true);
  });

  it('is false for drafters and viewers', () => {
    expect(canCreateSpace(null, [space('s1', 'A', 'space_drafter')])).toBe(false);
    expect(canCreateSpace(null, [space('s1', 'A', 'space_viewer')])).toBe(false);
    expect(canCreateSpace(null, [])).toBe(false);
  });
});

describe('SpaceStrip', () => {
  it('starts with the "Create a Space" card, then the Spaces in order', () => {
    render(<SpaceStrip orgRole={null} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items[0]!.textContent).toContain('Create a Space');
    expect(items[1]!.textContent).toContain('Engineering');
    expect(items[3]!.textContent).toContain('Product');
  });

  it('leaves out the create card for someone who cannot send', () => {
    ctx = { activeSpaceId: 's1', joinedSpaces: [space('s1', 'Engineering', 'space_viewer')] };
    render(<SpaceStrip orgRole={null} />);
    expect(screen.queryByText('Create a Space')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('links the create card to the form', () => {
    render(<SpaceStrip orgRole={null} />);
    expect(screen.getByRole('link', { name: /Create a Space/ }).getAttribute('href')).toBe('/spaces?new=1');
  });

  it('highlights the active Space and switches on a click', () => {
    render(<SpaceStrip orgRole={null} />);
    expect(screen.getByRole('button', { name: /Operations/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: /Engineering/ }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: /Product/ }));
    expect(setActiveSpaceId).toHaveBeenCalledWith('s3');
  });

  it('has buttons that scroll the row left and right', () => {
    render(<SpaceStrip orgRole={null} />);
    const row = screen.getByRole('list', { name: 'Your Spaces' });
    const scrollBy = vi.fn();
    row.scrollBy = scrollBy as unknown as typeof row.scrollBy;
    fireEvent.click(screen.getByRole('button', { name: 'Scroll Spaces right' }));
    fireEvent.click(screen.getByRole('button', { name: 'Scroll Spaces left' }));
    expect(scrollBy).toHaveBeenCalledTimes(2);
    expect((scrollBy.mock.calls[0]![0] as { left: number }).left).toBeGreaterThan(0);
    expect((scrollBy.mock.calls[1]![0] as { left: number }).left).toBeLessThan(0);
  });

  it('moves between cards with the arrow keys', () => {
    render(<SpaceStrip orgRole={null} />);
    const first = screen.getByRole('button', { name: /Engineering/ });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Operations/ }));
  });
});
