import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOTS = [path.resolve(__dirname, '..'), path.resolve(__dirname, '../../../worker/src')];
const SETTING = /\bset_config\b|\bSET\s+(SESSION\s+|LOCAL\s+)?(app\.|ROLE\b)/i;
const ALLOWED = path.resolve(__dirname, '../lib/tenant-db.ts');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (name === '__tests__') return [];
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return full.endsWith('.ts') ? [full] : [];
  });
}

describe('database settings', () => {
  it('are set only in tenant-db.ts, inside a transaction (ADR 0025); nowhere else in the api or the worker', () => {
    const offenders = ROOTS.flatMap(sourceFiles).filter(
      (file) => file !== ALLOWED && SETTING.test(readFileSync(file, 'utf8')),
    );
    expect(offenders.map((f) => path.relative(path.resolve(__dirname, '../../..'), f))).toEqual([]);
  });
});
