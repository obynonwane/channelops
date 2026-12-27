import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const src = resolve(here, '..');
const workerSrc = resolve(here, '../../../worker/src');

/** Files that still call or name Resend directly. Each later step of the provider work removes entries; none is added. */
const NOT_YET_MOVED = [
  'routes/branding.ts',
  'routes/byok.ts',
  'routes/connectors/email.ts',
  'routes/email-domains.ts',
  'routes/resend-webhook.ts',
];

const WORKER_NOT_YET_MOVED = [
  'processors/approval-escalation.ts',
  'processors/scheduled-reports.ts',
  'services/mailer.ts',
];

const NAMES = /api\.resend\.com|RESEND_(API|WEBHOOK)[A-Z_]*|\bResend\b/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'email-providers' ? [] : files(path);
    return path.endsWith('.ts') ? [path] : [];
  });
}

describe('no code outside the email adapters names a provider', () => {
  const offenders = files(src)
    .filter((f) => NAMES.test(readFileSync(f, 'utf8')))
    .map((f) => relative(src, f))
    .sort();

  it('names it only in the files not yet moved', () => {
    expect(offenders.filter((f) => !NOT_YET_MOVED.includes(f))).toEqual([]);
  });

  it('keeps the list of files not yet moved honest', () => {
    expect(NOT_YET_MOVED.filter((f) => !offenders.includes(f))).toEqual([]);
  });
});

describe('no worker code outside the email adapters names a provider', () => {
  const offenders = files(workerSrc)
    .filter((f) => NAMES.test(readFileSync(f, 'utf8')))
    .map((f) => relative(workerSrc, f))
    .sort();

  it('names it only in the files not yet moved', () => {
    expect(offenders.filter((f) => !WORKER_NOT_YET_MOVED.includes(f))).toEqual([]);
  });

  it('keeps the list of files not yet moved honest', () => {
    expect(WORKER_NOT_YET_MOVED.filter((f) => !offenders.includes(f))).toEqual([]);
  });
});
