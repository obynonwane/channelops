import { baSession, baUser } from '../db/index.js';
import type { Db } from '../db/index.js';

// Sign-in accounts and sessions belong to the authentication library and are global, not per organisation.

export async function createAuthUser(
  db: Db,
  data: { id: string; name: string; email: string; emailVerified: boolean },
) {
  await db.insert(baUser).values(data);
}

export async function createAuthSession(db: Db, data: { id: string; token: string; userId: string; expiresAt: Date }) {
  await db.insert(baSession).values(data);
}
