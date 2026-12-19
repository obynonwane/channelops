import { createHash } from 'crypto';
import { and, desc, eq, gte, isNotNull, isNull, sql } from 'drizzle-orm';
import { adminAuditLog, adminSessions, adminUsers } from '../../db/index.js';
import type { Db } from '../../db/index.js';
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

export async function listAdminAudit(db: Db, opts: { targetId?: string; limit: number }) {
  let query = db.select().from(adminAuditLog).$dynamic();
  if (opts.targetId) query = query.where(eq(adminAuditLog.targetId, opts.targetId));
  return query.orderBy(desc(adminAuditLog.createdAt)).limit(opts.limit);
}
