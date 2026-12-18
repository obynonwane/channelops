import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOTS = [path.resolve(__dirname, '..'), path.resolve(__dirname, '../../../worker/src')];
const SETTING = /\bset_config\b|\bSET\s+(SESSION\s+|LOCAL\s+)?app\./i;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (name === '__tests__') return [];
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return full.endsWith('.ts') ? [full] : [];
  });
}

describe('database settings', () => {
  it('are never set by the api or the worker: isolation is in the queries, not the connection (ADR 0024)', () => {
    const offenders = ROOTS.flatMap(sourceFiles).filter((file) => SETTING.test(readFileSync(file, 'utf8')));
    expect(offenders.map((f) => path.relative(path.resolve(__dirname, '../../..'), f))).toEqual([]);
  });
});
