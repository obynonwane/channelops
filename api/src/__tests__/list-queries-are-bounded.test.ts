/**
 * ADR 0030: a repository function that lists rows has a limit, or is named in the allowlist with its reason.
 * The check is a floor: it reads each exported `list*` function (and the channel reads), comments removed, for a `.limit(` call or a `limit:` option.
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { UNBOUNDED_LIST_REASONS } from './list-queries.allowlist.js';

const root = join(import.meta.dirname, '..', 'repositories');
const ALSO_CHECKED = ['getChannelsByOrg', 'getChannelsBySpace'];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : path.endsWith('.ts') ? [path] : [];
  });
}

function unboundedFunctions(): string[] {
  const found: string[] = [];
  for (const file of sourceFiles(root)) {
    for (const part of readFileSync(file, 'utf8').split(/^(?=export )/m)) {
      const name = /^export (?:async )?function (\w+)/.exec(part)?.[1];
      if (!name || !(name.startsWith('list') || ALSO_CHECKED.includes(name))) continue;
      const code = part.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      if (!/\.limit\(|\blimit\s*[:,]/.test(code)) found.push(name);
    }
  }
  return found;
}

const allowed = new Set(Object.values(UNBOUNDED_LIST_REASONS).flat());

describe('list queries are bounded', () => {
  it('has no unbounded list function outside the allowlist', () => {
    const missing = unboundedFunctions().filter((name) => !allowed.has(name));
    expect(
      missing,
      'add a limit and a cursor (src/lib/paging.ts), or name the function in list-queries.allowlist.ts with a reason',
    ).toEqual([]);
  });

  it('keeps the allowlist honest: every entry still exists and is still unbounded', () => {
    const unbounded = new Set(unboundedFunctions());
    const stale = [...allowed].filter((name) => !unbounded.has(name));
    expect(stale, 'remove these from list-queries.allowlist.ts').toEqual([]);
  });

  it('gives every allowlist group a written reason', () => {
    for (const reason of Object.keys(UNBOUNDED_LIST_REASONS)) expect(reason.length).toBeGreaterThan(20);
  });
});
