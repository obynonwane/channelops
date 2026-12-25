import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SRC = join(__dirname, '..');
const SETTINGS = ['app', '(app)', 'settings'].join(sep);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

/** Connecting or disconnecting a platform is an admin action. The settings layout sends everyone else away, so these controls must stay under it. */
const ADMIN_CONTROLS = [
  /connectors\.[a-z_]+\.disconnect\b/,
  /connectors\.[a-z_]+\.connect\b/,
  /\/api\/connectors\/[a-z-]+\/install\b/,
  /\/api\/connectors\/[a-z-]+\/connections\/[^`'"]*\bDELETE\b/,
];

describe('connect and disconnect controls', () => {
  it('sit only under the settings pages, which are for Org Owner and Org Admin', () => {
    const outside = sourceFiles(SRC).filter((file) => {
      const rel = relative(SRC, file);
      return !rel.startsWith(SETTINGS) && rel !== join('lib', 'api.ts');
    });
    const offenders = outside.filter((file) => {
      const text = readFileSync(file, 'utf8');
      return ADMIN_CONTROLS.some((pattern) => pattern.test(text));
    });
    expect(offenders.map((file) => relative(SRC, file))).toEqual([]);
  });

  it('are behind a layout that only lets Org Owner and Org Admin in', () => {
    const layout = readFileSync(join(SRC, 'app', '(app)', 'settings', 'layout.tsx'), 'utf8');
    expect(layout).toContain("orgRole === 'org_admin' || orgRole === 'org_owner'");
    expect(layout).toContain("router.replace('/spaces')");
  });

  it('let a Space Admin in only on the two page trees that hold no connect or disconnect control', () => {
    const layout = readFileSync(join(SRC, 'app', '(app)', 'settings', 'layout.tsx'), 'utf8');
    expect(layout).toContain("const SPACE_ADMIN_PAGES = ['/settings/webhooks', '/settings/endpoint-monitors'];");
    const files = ['webhooks', 'endpoint-monitors'].flatMap((page) =>
      sourceFiles(join(SRC, 'app', '(app)', 'settings', page)),
    );
    expect(files.length).toBeGreaterThan(2);
    for (const file of files) {
      expect(ADMIN_CONTROLS.some((pattern) => pattern.test(readFileSync(file, 'utf8')))).toBe(false);
    }
  });
});
