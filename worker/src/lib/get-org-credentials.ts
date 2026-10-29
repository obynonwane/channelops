import { createDecipheriv, createHash } from 'crypto';
import { eq, and } from 'drizzle-orm';
import { createDb, orgByokCredentials } from '../db/index.js';

function getEncryptionKey(): Buffer {
  const raw = process.env['BYOK_ENCRYPTION_KEY'];
  if (!raw) throw new Error('BYOK_ENCRYPTION_KEY is not set');
  return createHash('sha256').update(raw).digest();
}

function decryptCred(ciphertext: string): string {
  const key = getEncryptionKey();
  const buf = Buffer.from(ciphertext, 'base64');
  const iv = buf.subarray(0, 12);
  const authTag = buf.subarray(12, 28);
  const encrypted = buf.subarray(28);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

export async function getOrgCredential(orgId: string, provider: string): Promise<string | null> {
  if (!process.env['BYOK_ENCRYPTION_KEY']) return null;
  try {
    const db = createDb(process.env['DATABASE_URL']!);
    const row = await db.query.orgByokCredentials.findFirst({
      where: and(eq(orgByokCredentials.orgId, orgId), eq(orgByokCredentials.provider, provider)),
    });
    if (!row) return null;
    return decryptCred(row.encryptedKey);
  } catch {
    return null;
  }
}
