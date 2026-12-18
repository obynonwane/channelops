import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const SRC = path.resolve(__dirname, '..');
const REPOS = path.join(SRC, 'repositories');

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

function identifiers(node: ts.Node): Set<string> {
  const ids = new Set<string>();
  const walk = (n: ts.Node): void => {
    if (ts.isIdentifier(n)) ids.add(n.text);
    n.forEachChild(walk);
  };
  walk(node);
  return ids;
}

const NAMES_ORG = /\b(orgId|organizationId)\b/;
const READS_OR_CHANGES = /\.(select|update|delete|from)\(|\.query\./;

function onlyInserts(text: string): boolean {
  return text.includes('.insert(') && !READS_OR_CHANGES.test(text);
}

// A function that reads or changes a tenant table without an org condition on purpose. Each entry needs a reason.
// Functions named ...AcrossOrgs are cross-organisation by name, and functions that only insert carry their own org column.
const PAYMENT =
  'Payment settlement: the provider reports a reference or invoice id and the organisation is read from that row.';
const ALLOWED: Record<string, string> = {
  'announcement-templates.ts:visibleTo': 'Builds a condition only; every query that uses it adds the org condition.',
  'seat-removals.ts:announcementPayerIs': 'Builds a condition only; every query that uses it adds the org condition.',
  'seat-removals.ts:reminderPayerIs': 'Builds a condition only; every query that uses it adds the org condition.',
  'billing-records.ts:countActiveSubscriptionsByProvider': 'Platform-wide count for the payment switch-over check.',
  'billing-records.ts:findInvoiceByReference': PAYMENT,
  'billing-records.ts:findMethodUpdate': PAYMENT,
  'billing-records.ts:markInvoiceFailed': PAYMENT,
  'billing-records.ts:markInvoicePaid': PAYMENT,
  'billing-records.ts:markInvoiceRefunded': PAYMENT,
  'credit-purchases.ts:findPackPurchase': PAYMENT,
  'credit-wallets.ts:findWallet': 'The wallet key object carries orgId.',
  'credit-wallets.ts:lockWallet': 'The wallet key object carries orgId.',
  'team.ts:acceptInvite': 'The invite is found by its secret token, which names the organisation.',
  'team.ts:declineInvite': 'The invite is found by its secret token, which names the organisation.',
  'users.ts:getUserById': 'The signed-in user looking up their own row by their session id.',
};

export function findUnscoped(): string[] {
  const tables = tenantTables();
  const offenders: string[] = [];
  for (const file of readdirSync(REPOS).filter((f) => f.endsWith('.ts'))) {
    const sf = parse(path.join(REPOS, file));
    for (const fn of topLevelFunctions(sf)) {
      const used = [...identifiers(fn.node)].filter((id) => tables.has(id));
      if (used.length === 0 || NAMES_ORG.test(fn.text) || fn.name.endsWith('AcrossOrgs') || onlyInserts(fn.text))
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
      readdirSync(REPOS)
        .filter((f) => f.endsWith('.ts'))
        .flatMap((f) => topLevelFunctions(parse(path.join(REPOS, f))).map((fn) => `${f}:${fn.name}`)),
    );
    expect(Object.keys(ALLOWED).filter((k) => !present.has(k))).toEqual([]);
  });
});
