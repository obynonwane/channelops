/**
 * AES-256-GCM encrypt/decrypt for platform credentials (OAuth tokens, bot tokens).
 * The encryption key is derived from BETTER_AUTH_SECRET.
 *
 * Phase 1: tokens stored encrypted in platform_connections.meta.
 * Phase 2: migrate to AWS Secrets Manager / Vault.
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

function getDerivedKey(): Buffer {
  const secret = process.env['BETTER_AUTH_SECRET'] ?? '';
  // SHA-256 of the secret gives a stable 32-byte key.
  return createHash('sha256').update(secret).digest();
}

/** Encrypt plaintext → base64url ciphertext. */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_LENGTH);
  const key = getDerivedKey();
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Format: <iv_hex>:<encrypted_hex>:<tag_hex>
  return `${iv.toString('hex')}:${encrypted.toString('hex')}:${tag.toString('hex')}`;
}

/** Decrypt ciphertext (from encryptSecret) → plaintext. */
export function decryptSecret(ciphertext: string): string {
  const parts = ciphertext.split(':');
  if (parts.length !== 3) throw new Error('invalid ciphertext format');
  const [ivHex, encHex, tagHex] = parts as [string, string, string];
  const iv = Buffer.from(ivHex, 'hex');
  const enc = Buffer.from(encHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  if (tag.length !== TAG_LENGTH) throw new Error('invalid tag length');
  const key = getDerivedKey();
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}

const CIPHERTEXT = /^[0-9a-f]{24}:[0-9a-f]*:[0-9a-f]{32}$/;

/**
 * Decrypts a stored credential, or returns it unchanged when it is not ciphertext. Credentials saved before they were
 * encrypted are still plaintext; they become ciphertext the next time the connection is saved.
 */
export function decryptStoredSecret(value: string): string {
  return CIPHERTEXT.test(value) ? decryptSecret(value) : value;
}
