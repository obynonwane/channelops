import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import config from '../../next.config';

const root = path.join(__dirname, '..', '..');

describe('the Enterprise page is gone', () => {
  it('sends its old address to the pricing page, for good', async () => {
    const redirects = await config.redirects?.();
    expect(redirects).toContainEqual({ source: '/features/enterprise', destination: '/pricing', permanent: true });
  });

  it('has no page of its own, and the menu does not link to it', () => {
    expect(existsSync(path.join(root, 'src/app/features/enterprise/page.tsx'))).toBe(false);
    expect(readFileSync(path.join(root, 'src/components/MegaNav.tsx'), 'utf8')).not.toContain('/features/enterprise');
  });
});
