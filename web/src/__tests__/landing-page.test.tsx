import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('next/link', () => ({
  default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...p}>
      {children}
    </a>
  ),
}));
vi.mock('../components/MegaNav', () => ({ MegaNav: () => <nav data-testid="nav" /> }));
vi.mock('../components/PublicLayout', () => ({ PublicFooter: () => <footer data-testid="footer" /> }));

import Home from '../app/page';

afterEach(cleanup);

describe('landing page (DEV-195)', () => {
  it('shows the sections in order and no others', () => {
    const { container } = render(<Home />);
    const ids = Array.from(container.querySelectorAll('main > section')).map((s) => s.id);
    expect(ids).toEqual(['hero', 'how-it-works', 'product', 'platforms', 'pricing', 'faq', 'closing']);
  });

  it('has one Signal call to action in the hero and the same one in the closing band', () => {
    const { container } = render(<Home />);
    const ctas = container.querySelectorAll('a.lp-cta');
    expect(ctas).toHaveLength(2);
    ctas.forEach((a) => expect(a.getAttribute('href')).toBe('/sign-up'));
  });

  it('shows all five status markers in the product view', () => {
    const { container } = render(<Home />);
    const product = container.querySelector('#product')!;
    const kinds = Array.from(product.querySelectorAll('[data-status-marker]')).map((m) =>
      m.getAttribute('data-status-marker'),
    );
    expect(kinds.sort()).toEqual(['delivered', 'failed', 'read', 'sent', 'waiting']);
  });

  it('states no price', () => {
    const { container } = render(<Home />);
    expect(container.querySelector('#pricing')!.textContent).not.toMatch(/[$€£]\s?\d|\d\s?(USD|EUR)/);
  });

  it('stops the orbit under reduced motion and runs no timers', () => {
    const css = readFileSync(join(__dirname, '..', 'components', 'landing', 'landing.css'), 'utf8');
    const reduced = css.slice(css.indexOf('prefers-reduced-motion: reduce'));
    for (const sel of [
      '.lp-ring',
      '.lp-orb-face',
      '.lp-meridian',
      '.lp-type',
      '.lp-caret',
      '.lp-send',
      '.lp-beam span',
      '.lp-glow',
      '.lp-pulse',
    ])
      expect(reduced).toContain(sel);
    expect(reduced).toMatch(/animation:\s*none/);
    const dir = join(__dirname, '..', 'components', 'landing');
    const files = [
      join(__dirname, '..', 'app', 'page.tsx'),
      join(__dirname, '..', 'components', 'StatusDot.tsx'),
    ].concat(
      readdirSync(dir)
        .filter((f) => f.endsWith('.tsx'))
        .map((f) => join(dir, f)),
    );
    files.forEach((f) => expect(readFileSync(f, 'utf8')).not.toMatch(/setInterval|setTimeout|use client/));
  });
});
