import { createHash } from 'crypto';
import { and, desc, eq, getTableColumns, gte, isNotNull, isNull, like, sql } from 'drizzle-orm';
import { adminAuditLog, adminSessions, adminUsers } from '../../db/index.js';
import type { Db } from '../../db/index.js';
import { escapeLike, firstPageTotal, type PageCursor } from '../../lib/paging.js';
import type { Tx } from '../credit-wallets.js';

// Staff queries: the admin panel's own accounts, sessions and audit log. They belong to no organisation.

const active = isNull(adminUsers.deactivatedAt);

/** Invite and reset tokens are stored as a SHA-256 hash, so a read of the table does not give a working link. */
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function findActiveAdminByEmail(db: Db, email: string) {
  return db.query.adminUsers.findFirst({
    where: and(eq(adminUsers.email, email), active),
    columns: { id: true, email: true, name: true, role: true, passwordHash: true },
  });
}

/** An admin who has set a password. A pending invite does not count, so a lost invite email cannot lock everyone out. */
export async function anyActiveAdminExists(db: Db | Tx): Promise<boolean> {
  const row = await db.query.adminUsers.findFirst({
    where: and(active, isNotNull(adminUsers.passwordHash)),
    columns: { id: true },
  });
  return Boolean(row);
}

export async function findAdminByInviteToken(db: Db, token: string) {
  return db.query.adminUsers.findFirst({
    where: eq(adminUsers.inviteToken, hashToken(token)),
    columns: { name: true, email: true, role: true, inviteExpiresAt: true, passwordHash: true },
  });
}

export async function findActiveAdminByInviteToken(db: Db, token: string) {
  return db.query.adminUsers.findFirst({
    where: and(eq(adminUsers.inviteToken, hashToken(token)), active),
    columns: { id: true, email: true, name: true, role: true, inviteExpiresAt: true, passwordHash: true },
  });
}

export async function activateAdminAccount(db: Db, id: string, passwordHash: string) {
  await db
    .update(adminUsers)
    .set({ passwordHash, inviteToken: null, inviteExpiresAt: null, lastLoginAt: new Date() })
    .where(eq(adminUsers.id, id));
}

export async function findActiveAdminForReset(db: Db, email: string) {
  return db.query.adminUsers.findFirst({
    where: and(eq(adminUsers.email, email), active),
    columns: { id: true, name: true, email: true, passwordHash: true },
  });
}

export async function saveAdminResetToken(db: Db, id: string, resetToken: string, resetTokenExpiresAt: Date) {
  await db
    .update(adminUsers)
    .set({ resetToken: hashToken(resetToken), resetTokenExpiresAt })
    .where(eq(adminUsers.id, id));
}

export async function findAdminByResetToken(db: Db, token: string) {
  return db.query.adminUsers.findFirst({
    where: eq(adminUsers.resetToken, hashToken(token)),
    columns: { name: true, email: true, resetTokenExpiresAt: true },
  });
}

export async function findActiveAdminByResetToken(db: Db, token: string) {
  return db.query.adminUsers.findFirst({
    where: and(eq(adminUsers.resetToken, hashToken(token)), active),
    columns: { id: true, email: true, resetTokenExpiresAt: true },
  });
}

export async function setAdminPasswordFromReset(db: Db, id: string, passwordHash: string) {
  await db
    .update(adminUsers)
    .set({ passwordHash, resetToken: null, resetTokenExpiresAt: null })
    .where(eq(adminUsers.id, id));
}

export async function recordAdminLogin(db: Db, id: string) {
  await db.update(adminUsers).set({ lastLoginAt: new Date() }).where(eq(adminUsers.id, id));
}

export async function createAdminSession(
  db: Db,
  data: { jti: string; userId: string; email: string; role: string; expiresAt: Date },
) {
  await db.insert(adminSessions).values(data).onConflictDoNothing();
}

export async function findAdminSessionByJti(db: Db, jti: string) {
  return db.query.adminSessions.findFirst({
    where: eq(adminSessions.jti, jti),
    columns: { revokedAt: true, id: true },
  });
}

export async function touchAdminSessionByJti(db: Db, jti: string) {
  await db.update(adminSessions).set({ lastSeenAt: new Date() }).where(eq(adminSessions.jti, jti));
}

export async function revokeAdminSessionByJti(db: Db, jti: string) {
  await db.update(adminSessions).set({ revokedAt: new Date() }).where(eq(adminSessions.jti, jti));
}

export async function listLiveAdminSessions(db: Db, now: Date) {
  return db
    .select({
      id: adminSessions.id,
      jti: adminSessions.jti,
      email: adminSessions.email,
      role: adminSessions.role,
      issuedAt: adminSessions.issuedAt,
      expiresAt: adminSessions.expiresAt,
      lastSeenAt: adminSessions.lastSeenAt,
      userAgent: adminSessions.userAgent,
      revokedAt: adminSessions.revokedAt,
    })
    .from(adminSessions)
    .where(gte(adminSessions.expiresAt, now))
    .orderBy(desc(adminSessions.issuedAt))
    .limit(100);
}

export async function getAdminSession(db: Db, id: string) {
  return db.query.adminSessions.findFirst({ where: eq(adminSessions.id, id) });
}

export async function revokeAdminSession(db: Db, id: string) {
  await db.update(adminSessions).set({ revokedAt: new Date() }).where(eq(adminSessions.id, id));
}

export async function listActiveAdminUsers(db: Db) {
  return db
    .select({
      id: adminUsers.id,
      email: adminUsers.email,
      name: adminUsers.name,
      role: adminUsers.role,
      lastLoginAt: adminUsers.lastLoginAt,
      createdAt: adminUsers.createdAt,
      deactivatedAt: adminUsers.deactivatedAt,
      invitePending: sql<boolean>`(${adminUsers.inviteToken} IS NOT NULL)`,
    })
    .from(adminUsers)
    .where(active)
    .orderBy(desc(adminUsers.createdAt));
}

export async function findAdminByEmail(db: Db, email: string) {
  return db.query.adminUsers.findFirst({ where: eq(adminUsers.email, email) });
}

export async function findAdminById(db: Db, id: string) {
  return db.query.adminUsers.findFirst({ where: eq(adminUsers.id, id) });
}

export async function findActiveAdminById(db: Db, id: string) {
  return db.query.adminUsers.findFirst({
    where: and(eq(adminUsers.id, id), active),
    columns: { id: true, email: true, name: true, role: true, passwordHash: true },
  });
}

export async function createAdminInvite(
  db: Db,
  data: {
    email: string;
    name: string;
    role: 'super_admin' | 'support' | 'growth';
    inviteToken: string;
    inviteExpiresAt: Date;
  },
) {
  const [row] = await db
    .insert(adminUsers)
    .values({ ...data, inviteToken: hashToken(data.inviteToken) })
    .returning({ id: adminUsers.id, email: adminUsers.email, name: adminUsers.name, role: adminUsers.role });
  return row;
}

export async function updateAdminUser(db: Db, id: string, updates: Record<string, unknown>) {
  const [row] = await db.update(adminUsers).set(updates).where(eq(adminUsers.id, id)).returning({
    id: adminUsers.id,
    email: adminUsers.email,
    name: adminUsers.name,
    role: adminUsers.role,
    lastLoginAt: adminUsers.lastLoginAt,
    createdAt: adminUsers.createdAt,
    deactivatedAt: adminUsers.deactivatedAt,
  });
  return row;
}

export async function saveAdminInviteToken(db: Db, id: string, inviteToken: string, inviteExpiresAt: Date) {
  await db
    .update(adminUsers)
    .set({ inviteToken: hashToken(inviteToken), inviteExpiresAt })
    .where(eq(adminUsers.id, id));
}

export async function deactivateAdminUser(db: Db, id: string) {
  await db.update(adminUsers).set({ deactivatedAt: new Date() }).where(eq(adminUsers.id, id));
}

export async function appendAdminAudit(db: Db | Tx, values: typeof adminAuditLog.$inferInsert) {
  await db.insert(adminAuditLog).values(values);
}

type AuditFilters = {
  targetId?: string | undefined;
  action?: string | undefined;
  exactAction?: boolean | undefined;
  actor?: string | undefined;
};

function auditMatch(f: AuditFilters) {
  return and(
    f.targetId ? eq(adminAuditLog.targetId, f.targetId) : undefined,
    f.action
      ? f.exactAction
        ? eq(adminAuditLog.action, f.action)
        : like(adminAuditLog.action, `${escapeLike(f.action)}%`)
      : undefined,
    f.actor ? eq(adminAuditLog.actorEmail, f.actor) : undefined,
  );
}

/** Newest entry first. The action filter matches the start of the action name unless `exactAction` is set; the actor filter is an exact email. */
export async function listAdminAuditPage(
  db: Db,
  page: AuditFilters & { limit: number; after?: PageCursor | undefined },
) {
  const match = auditMatch(page);
  const after = page.after
    ? sql`(${adminAuditLog.createdAt}, ${adminAuditLog.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ ...getTableColumns(adminAuditLog), sortKey: sql<string>`${adminAuditLog.createdAt}::text` })
      .from(adminAuditLog)
      .where(and(match, after))
      .orderBy(desc(adminAuditLog.createdAt), desc(adminAuditLog.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(adminAuditLog)
        .where(match),
    ),
  ]);
  return { rows, total };
}

const AUDIT_OPTION_LIMIT = 500;

/** The action names and the people that appear in the log, for the filter lists. */
export async function listAdminAuditOptions(db: Db) {
  const [actions, actors] = await Promise.all([
    db
      .selectDistinct({ value: adminAuditLog.action })
      .from(adminAuditLog)
      .orderBy(adminAuditLog.action)
      .limit(AUDIT_OPTION_LIMIT),
    db
      .selectDistinct({ value: adminAuditLog.actorEmail })
      .from(adminAuditLog)
      .where(isNotNull(adminAuditLog.actorEmail))
      .orderBy(adminAuditLog.actorEmail)
      .limit(AUDIT_OPTION_LIMIT),
  ]);
  return { actions: actions.map((r) => r.value), actors: actors.flatMap((r) => (r.value ? [r.value] : [])) };
}
