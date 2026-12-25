import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const SRC = path.resolve(__dirname, '..');
const SCANNED = ['repositories'];
const SKIPPED_DIRS = new Set(['admin', '__tests__']);

function scannedFiles(dir = ''): string[] {
  const roots = dir === '' ? SCANNED : [dir];
  return roots.flatMap((root) =>
    readdirSync(path.join(SRC, root), { withFileTypes: true }).flatMap((entry) => {
      const rel = path.join(root, entry.name);
      if (entry.isDirectory()) return SKIPPED_DIRS.has(entry.name) ? [] : scannedFiles(rel);
      return entry.name.endsWith('.ts') ? [rel] : [];
    }),
  );
}

function parse(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
}

function tenantTables(): Set<string> {
  const sf = parse(path.join(SRC, 'db/schema.ts'));
  const names = new Set<string>();
  sf.forEachChild((node) => {
    if (!ts.isVariableStatement(node)) return;
    for (const decl of node.declarationList.declarations) {
      const init = decl.initializer;
      if (!init || !ts.isIdentifier(decl.name) || !init.getText(sf).startsWith('pgTable(')) continue;
      if (/uuid\('org_id'\)/.test(init.getText(sf))) names.add(decl.name.text);
    }
  });
  return names;
}

interface Fn {
  name: string;
  text: string;
  node: ts.Node;
}

function topLevelFunctions(sf: ts.SourceFile): Fn[] {
  const out: Fn[] = [];
  sf.forEachChild((node) => {
    if (ts.isFunctionDeclaration(node) && node.name && node.body) {
      out.push({ name: node.name.text, text: node.getText(sf), node });
    } else if (ts.isVariableStatement(node)) {
      for (const d of node.declarationList.declarations) {
        const init = d.initializer;
        if (ts.isIdentifier(d.name) && init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
          out.push({ name: d.name.text, text: init.getText(sf), node: init });
        }
      }
    }
  });
  return out;
}

function usesOrgOutsideParameters(node: ts.Node): boolean {
  let found = false;
  const walk = (n: ts.Node): void => {
    if (found) return;
    if (ts.isIdentifier(n) && ORG_NAMES.has(n.text)) found = true;
    n.forEachChild(walk);
  };
  const body = (node as ts.FunctionLikeDeclaration).body;
  if (body) walk(body);
  return found;
}

function identifiers(node: ts.Node): Set<string> {
  const ids = new Set<string>();
  const walk = (n: ts.Node): void => {
    if (ts.isIdentifier(n)) ids.add(n.text);
    n.forEachChild(walk);
  };
  walk(node);
  return ids;
}

const ORG_NAMES = new Set(['orgId', 'organizationId']);
const READS_OR_CHANGES = /\.(select|update|delete|from)\(|\.query\./;

function onlyInserts(text: string): boolean {
  return text.includes('.insert(') && !READS_OR_CHANGES.test(text);
}

// A function that reads or changes a tenant table without an org condition on purpose. Each entry needs a reason.
// Functions named ...AcrossOrgs are cross-organisation by name, and functions that only insert carry their own org column.
const PAYMENT =
  'Payment settlement: the provider reports a reference or invoice id and the organisation is read from that row.';
const ALLOWED: Record<string, string> = {
  'repositories/announcement-templates.ts:inScope':
    'Builds a condition only; every query that uses it is keyed by the organisation.',
  'repositories/slack-install-links.ts:live':
    'Builds a condition only; every query that uses it is keyed by the secret hash.',
  'repositories/slack-install-links.ts:findLiveSlackInstallLink':
    'Install link: the hash of the secret is the key and names the organisation, which the link then supplies; a Slack admin has no session.',
  'repositories/slack-install-links.ts:claimSlackInstallLink':
    'Install link: the hash of the secret is the key and names the organisation, which the link then supplies; a Slack admin has no session.',
  'repositories/slack-install-links.ts:releaseSlackInstallLink':
    'Called only with the id of a link this request just claimed through the secret hash.',
  'repositories/slack-install-links.ts:attachConnectionToLink':
    'Called only with the id of a link this request just claimed through the secret hash.',
  'repositories/announcement-templates.ts:visibleTo':
    'Builds a condition only; every query that uses it adds the org condition.',
  'repositories/seat-removals.ts:announcementPayerIs':
    'Builds a condition only; every query that uses it adds the org condition.',
  'repositories/seat-removals.ts:reminderPayerIs':
    'Builds a condition only; every query that uses it adds the org condition.',
  'repositories/billing-records.ts:countActiveSubscriptionsByProvider':
    'Platform-wide count for the payment switch-over check.',
  'repositories/billing-records.ts:findInvoiceByReference': PAYMENT,
  'repositories/billing-records.ts:findMethodUpdate': PAYMENT,
  'repositories/billing-records.ts:markInvoiceFailed': PAYMENT,
  'repositories/billing-records.ts:markInvoicePaid': PAYMENT,
  'repositories/billing-records.ts:markInvoiceRefunded': PAYMENT,
  'repositories/credit-purchases.ts:findPackPurchase': PAYMENT,
  'repositories/credit-wallets.ts:findWallet': 'The wallet key object carries orgId.',
  'repositories/credit-wallets.ts:lockWallet': 'The wallet key object carries orgId.',
  'repositories/team.ts:acceptInvite': 'The invite is found by its secret token, which names the organisation.',
  'repositories/team.ts:declineInvite': 'The invite is found by its secret token, which names the organisation.',
  'repositories/users.ts:getUserById': 'The signed-in user looking up their own row by their session id.',
};

export function findUnscoped(): string[] {
  const tables = tenantTables();
  const offenders: string[] = [];
  for (const file of scannedFiles()) {
    const sf = parse(path.join(SRC, file));
    for (const fn of topLevelFunctions(sf)) {
      const used = [...identifiers(fn.node)].filter((id) => tables.has(id));
      if (
        used.length === 0 ||
        usesOrgOutsideParameters(fn.node) ||
        fn.name.endsWith('AcrossOrgs') ||
        onlyInserts(fn.text)
      )
        continue;
      const key = `${file}:${fn.name}`;
      if (!(key in ALLOWED)) offenders.push(`${key} (${used.join(', ')})`);
    }
  }
  return offenders.sort();
}

describe('repository functions on tenant tables', () => {
  it('know the organisation: take orgId and use it, or be listed with a reason (ADR 0017)', () => {
    expect(findUnscoped()).toEqual([]);
  });

  it('has no stale allowlist entries', () => {
    const present = new Set(
      scannedFiles().flatMap((f) => topLevelFunctions(parse(path.join(SRC, f))).map((fn) => `${f}:${fn.name}`)),
    );
    expect(Object.keys(ALLOWED).filter((k) => !present.has(k))).toEqual([]);
  });
});
