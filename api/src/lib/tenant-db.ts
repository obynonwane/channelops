import { AsyncLocalStorage } from 'node:async_hooks';
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';

interface Scope {
  tx: Db;
  orgId: string;
  open: boolean;
}

const scopes = new AsyncLocalStorage<Scope>();

/** Thrown inside the request transaction to roll it back after the handler failed; the error response is already set. */
export class RequestFailed extends Error {}

export const tenantRlsEnabled = (): boolean => process.env['TENANT_RLS'] === 'on';

/** The current request's transaction, only while it is open: work left running after the response uses the owner connection. */
export function requestScopedDb(): Db | undefined {
  const scope = scopes.getStore();
  return scope?.open ? scope.tx : undefined;
}

/**
 * Runs `work` in one transaction as the channelops_app role with the organisation set, so the database refuses other
 * organisations' rows (ADR 0025). Both settings last only until the transaction ends. This is the only place the
 * api sets a role or a database setting. Called again inside an open scope for the same organisation (several routers on one
 * path each apply the middleware), it reuses that transaction: a second one would wait for a connection while holding one.
 */
export async function runAsOrg<T>(db: Db, orgId: string, work: () => Promise<T>): Promise<T> {
  const current = scopes.getStore();
  if (current?.open && current.orgId === orgId) return work();
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local role channelops_app`);
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
    const scope: Scope = { tx: tx as unknown as Db, orgId, open: true };
    try {
      return await scopes.run(scope, work);
    } finally {
      scope.open = false;
    }
  });
}
