import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

describe('the pricing page describes one plan', () => {
  it('does not offer single sign-on, a domain or a service agreement as something for larger teams', () => {
    const page = readFileSync(path.join(__dirname, '..', 'app/pricing/page.tsx'), 'utf8');
    expect(page).not.toMatch(/larger teams/i);
    expect(page).not.toMatch(/service agreement/i);
  });
});
