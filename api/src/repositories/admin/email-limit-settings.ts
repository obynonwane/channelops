import { and, eq, like } from 'drizzle-orm';
import { systemSettings, type Db } from '../../db/index.js';
import type { Tx } from '../credit-wallets.js';

export const ORG_LIMIT_PREFIX = 'email_limit_org_';

export async function readSettingRows(db: Db, where: { prefix: string }) {
  return db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(like(systemSettings.key, `${where.prefix}%`));
}

export async function findSettingValue(db: Db, key: string): Promise<string | undefined> {
  const row = await db.query.systemSettings.findFirst({ where: eq(systemSettings.key, key), columns: { value: true } });
  return row?.value;
}

export async function upsertSetting(tx: Tx, row: { key: string; value: string; description: string }, by: string) {
  await tx
    .insert(systemSettings)
    .values({ ...row, updatedBy: by })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { value: row.value, updatedBy: by, updatedAt: new Date() },
    });
}

export async function deleteSetting(tx: Tx, key: string): Promise<boolean> {
  const gone = await tx
    .delete(systemSettings)
    .where(and(eq(systemSettings.key, key)))
    .returning({ key: systemSettings.key });
  return gone.length > 0;
}
