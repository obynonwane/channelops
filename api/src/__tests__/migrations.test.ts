/**
 * Static migration integrity checks — no database required.
 *
 * Each SQL file in api/migrations/ must:
 *   1. Contain "-- UP" section
 *   2. Contain "-- DOWN" section
 *   3. Have UP before DOWN
 *   4. Have non-empty body in both sections
 *   5. Not add a NOT NULL column without a DEFAULT (backward-compat rule)
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it, expect } from 'vitest';

const MIGRATIONS_DIR = resolve(import.meta.dirname, '../../migrations');

function getMigrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

describe('migration file integrity', () => {
  const files = getMigrationFiles();

  it('finds at least one migration file', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    describe(file, () => {
      const content = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
      const upIdx = content.indexOf('-- UP');
      const downIdx = content.indexOf('-- DOWN');

      it('has an UP section', () => {
        expect(upIdx, `${file} missing "-- UP"`).toBeGreaterThanOrEqual(0);
      });

      it('has a DOWN section', () => {
        expect(downIdx, `${file} missing "-- DOWN"`).toBeGreaterThanOrEqual(0);
      });

      it('has UP before DOWN', () => {
        if (upIdx === -1 || downIdx === -1) return;
        expect(upIdx, `${file}: UP must come before DOWN`).toBeLessThan(downIdx);
      });

      it('UP section is non-empty', () => {
        if (upIdx === -1 || downIdx === -1) return;
        const upBody = content.slice(upIdx + '-- UP'.length, downIdx).trim();
        expect(upBody.length, `${file}: UP section is empty`).toBeGreaterThan(0);
      });

      it('DOWN section is non-empty', () => {
        if (downIdx === -1) return;
        const downBody = content.slice(downIdx + '-- DOWN'.length).trim();
        expect(downBody.length, `${file}: DOWN section is empty`).toBeGreaterThan(0);
      });

      it('does not add NOT NULL column without DEFAULT', () => {
        if (upIdx === -1 || downIdx === -1) return;
        const upBody = content.slice(upIdx + '-- UP'.length, downIdx);
        // Pattern: ADD COLUMN ... NOT NULL without a trailing DEFAULT
        // Allow: ADD COLUMN foo TEXT NOT NULL DEFAULT 'x'
        // Disallow: ADD COLUMN foo TEXT NOT NULL  (no DEFAULT)
        const addNotNullNoDefault = /ADD\s+COLUMN\s+\S+\s+\S+[^;]*NOT\s+NULL(?!\s*DEFAULT)/gi;
        const matches = upBody.match(addNotNullNoDefault) ?? [];
        const suspicious = matches.filter((m) => !m.toUpperCase().includes('DEFAULT'));
        expect(
          suspicious,
          `${file}: NOT NULL column(s) added without DEFAULT — backfill or add DEFAULT first:\n  ${suspicious.join('\n  ')}`,
        ).toHaveLength(0);
      });
    });
  }
});
