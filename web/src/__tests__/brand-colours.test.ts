import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const OLD_BRAND = [/#C84000/i, /#A33500/i, /#FEF0E[67]/i, /#FFF1EA/i, /#F9C4A0/i, /rgba\(\s*200\s*,\s*64\s*,\s*0/i];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

describe('brand colours (ADR 0046)', () => {
  it('leaves no old ChannelOps orange in the web sources; colours come from the variables in globals.css', () => {
    const offenders = sources(join(__dirname, '..')).filter((file) => {
      const text = readFileSync(file, 'utf8');
      return OLD_BRAND.some((re) => re.test(text));
    });
    expect(offenders).toEqual([]);
  });

  it('keeps Signal coral, Ink and Coral deep defined once, in globals.css', () => {
    const css = readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8');
    expect(css).toMatch(/--color-signal:\s*#ff5a3c/i);
    expect(css).toMatch(/--color-brand-ink:\s*#141a33/i);
    expect(css).toMatch(/--color-brand:\s*#c42e14/i);
  });
});
