import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { orgs, samlCache } from '../db/index.js';
import { DbCacheProvider } from '../services/saml-cache-provider.js';

const db = getDb();
let orgA = '';
let orgB = '';

beforeAll(async () => {
  const rows = await db
    .insert(orgs)
    .values([
      { name: `saml-cache-a-${Date.now()}`, slug: `saml-cache-a-${Date.now()}` },
      { name: `saml-cache-b-${Date.now()}`, slug: `saml-cache-b-${Date.now()}` },
    ])
    .returning({ id: orgs.id });
  orgA = rows[0]?.id ?? '';
  orgB = rows[1]?.id ?? '';
});

afterAll(async () => {
  await db.delete(orgs).where(eq(orgs.id, orgA));
  await db.delete(orgs).where(eq(orgs.id, orgB));
});

describe('database sign-in cache', () => {
  it('gives a saved request id back once', async () => {
    const cache = new DbCacheProvider(db, orgA, 60_000);
    await cache.saveAsync('_req1', 'now');
    expect(await cache.getAsync('_req1')).toBe('now');
    expect(await cache.consumeAsync('_req1')).toBe('now');
    expect(await cache.consumeAsync('_req1')).toBeNull();
  });

  it('lets only one of two simultaneous callers consume an id', async () => {
    const cache = new DbCacheProvider(db, orgA, 60_000);
    await cache.saveAsync('_req2', 'now');
    const results = await Promise.all([cache.consumeAsync('_req2'), cache.consumeAsync('_req2')]);
    expect(results.filter((r) => r !== null)).toHaveLength(1);
  });

  it('refuses to save an assertion id twice', async () => {
    const cache = new DbCacheProvider(db, orgA, 60_000);
    const until = Date.now() + 60_000;
    expect(await cache.saveIfAbsentAsync('assertion-1', 'x', until)).toBe(true);
    expect(await cache.saveIfAbsentAsync('assertion-1', 'x', until)).toBe(false);
  });

  it('accepts an assertion id again once its time has passed', async () => {
    const cache = new DbCacheProvider(db, orgA, 60_000);
    expect(await cache.saveIfAbsentAsync('assertion-2', 'x', Date.now() - 1000)).toBe(true);
    expect(await cache.saveIfAbsentAsync('assertion-2', 'x', Date.now() + 60_000)).toBe(true);
  });

  it('does not give one organisation the ids of another', async () => {
    await new DbCacheProvider(db, orgA, 60_000).saveAsync('_shared', 'a');
    expect(await new DbCacheProvider(db, orgB, 60_000).consumeAsync('_shared')).toBeNull();
    expect(await new DbCacheProvider(db, orgA, 60_000).consumeAsync('_shared')).toBe('a');
  });

  it('does not return an expired id, and removes it the next time one is saved', async () => {
    await new DbCacheProvider(db, orgA, -1000).saveAsync('_old', 'now');
    expect(await new DbCacheProvider(db, orgA, 60_000).getAsync('_old')).toBeNull();
    await new DbCacheProvider(db, orgA, 60_000).saveAsync('_fresh', 'now');
    const left = await db.query.samlCache.findFirst({ where: eq(samlCache.key, `${orgA}:_old`) });
    expect(left).toBeUndefined();
  });
});
