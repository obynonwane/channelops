import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

describe('support address', () => {
  it('no page names a channelops.io mailbox other than a sender default', () => {
    const src = join(__dirname, '..');
    const hits = files(src).filter(
      (f) => !f.includes('__tests__') && /\b(?!noreply@|admin@)[\w.+-]+@channelops\.io/.test(readFileSync(f, 'utf8')),
    );
    expect(hits).toEqual([]);
  });
});
