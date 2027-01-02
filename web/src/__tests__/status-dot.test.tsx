import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import StatusDot, { type StatusKind } from '../components/StatusDot';

afterEach(cleanup);

describe('StatusDot', () => {
  it.each<[StatusKind, string]>([
    ['waiting', 'Waiting for reply'],
    ['sent', 'Sent'],
    ['delivered', 'Delivered'],
    ['read', 'Read'],
    ['failed', 'Failed'],
  ])('shows the %s marker with its word', (kind, label) => {
    const { container } = render(<StatusDot kind={kind} label={label} />);
    expect(screen.getByText(label)).toBeTruthy();
    expect(container.querySelector(`[data-status-marker="${kind}"]`)).not.toBeNull();
  });

  it('draws waiting as an open ring and arrived states as filled dots', () => {
    const { container } = render(
      <>
        <StatusDot kind="waiting" label="Waiting for reply" />
        <StatusDot kind="read" label="Read" />
      </>,
    );
    const ring = container.querySelector<HTMLElement>('[data-status-marker="waiting"]')!;
    const dot = container.querySelector<HTMLElement>('[data-status-marker="read"]')!;
    expect(ring.style.border).toContain('var(--color-signal)');
    expect(ring.style.background).toBe('');
    expect(dot.style.background).toBe('var(--color-signal)');
  });

  it('keeps the marker out of the reading order, so the word carries the meaning', () => {
    const { container } = render(<StatusDot kind="failed" label="Failed" />);
    expect(container.querySelector('[data-status-marker]')?.getAttribute('aria-hidden')).toBe('true');
  });
});
