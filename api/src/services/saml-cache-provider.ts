import type { CacheItem, CacheProvider } from '@node-saml/node-saml';
import type { Db } from '../db/index.js';
import {
  getSamlCacheEntry,
  putSamlCacheEntry,
  putSamlCacheEntryIfAbsent,
  takeSamlCacheEntry,
} from '../repositories/saml-cache.js';

/** The sign-in library's cache, kept in the database so every api process shares it. Keys belong to one organisation. */
export class DbCacheProvider implements CacheProvider {
  constructor(
    private readonly db: Db,
    private readonly orgId: string,
    private readonly keepMs: number,
  ) {}

  private scoped(key: string): string {
    return `${this.orgId}:${key}`;
  }

  async saveAsync(key: string, value: string): Promise<CacheItem | null> {
    const createdAt = Date.now();
    await putSamlCacheEntry(this.db, {
      key: this.scoped(key),
      orgId: this.orgId,
      value,
      expiresAt: new Date(createdAt + this.keepMs),
    });
    return { value, createdAt };
  }

  getAsync(key: string): Promise<string | null> {
    return getSamlCacheEntry(this.db, this.orgId, this.scoped(key));
  }

  consumeAsync(key: string): Promise<string | null> {
    return takeSamlCacheEntry(this.db, this.orgId, this.scoped(key));
  }

  saveIfAbsentAsync(key: string, value: string, expiresAtMs: number): Promise<boolean> {
    return putSamlCacheEntryIfAbsent(this.db, {
      key: this.scoped(key),
      orgId: this.orgId,
      value,
      expiresAt: new Date(expiresAtMs),
    });
  }

  async removeAsync(key: string | null): Promise<string | null> {
    return key === null ? null : takeSamlCacheEntry(this.db, this.orgId, this.scoped(key));
  }
}
