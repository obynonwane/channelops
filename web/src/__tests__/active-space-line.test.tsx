import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

let ctx: { activeSpace: unknown };
vi.mock('../contexts/SpaceContext', () => ({ useSpace: () => ctx }));

import { ActiveSpaceLine } from '../components/ActiveSpaceLine';

beforeEach(() => {
  ctx = { activeSpace: { id: 's1', name: 'Tech Operations' } };
});

describe('ActiveSpaceLine', () => {
  it('says which Space the page acts on, at all times', () => {
    render(<ActiveSpaceLine label="Sending in" />);
    expect(screen.getByText('Sending in: Tech Operations')).toBeTruthy();
  });

  it('shows nothing before the Space is known', () => {
    ctx = { activeSpace: null };
    const { container } = render(<ActiveSpaceLine label="Channels in" />);
    expect(container.textContent).toBe('');
  });
});
