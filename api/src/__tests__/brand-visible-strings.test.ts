import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const KEPT = /managedByChannelOps|ManagedByChannelOps|X-ChannelOps-|ChannelOpsBot/g;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path);
    return name.endsWith('.ts') ? [path] : [];
  });
}

describe('brand-visible strings (ADR 0046)', () => {
  it('says Sako, not ChannelOps, in everything a customer or partner can read', () => {
    const offenders = sources(join(__dirname, '..')).flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => !line.trim().startsWith('//') && !line.trim().startsWith('*'))
        .filter((line) => /ChannelOps/.test(line.replace(KEPT, '')))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });

  it('keeps the old burnt orange out of api and worker sources', () => {
    const offenders = sources(join(__dirname, '..')).filter((file) =>
      /#C84000|0xc84000/i.test(readFileSync(file, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});
