import { describe, it, expect, afterAll } from 'vitest';
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { oauthStateUses } from '../db/index.js';
import { consumeOAuthState, generateOAuthState } from '../lib/oauth-state.js';

const db = getDb();
const used: string[] = [];
const hash = (state: string) => createHash('sha256').update(state).digest('hex');

afterAll(async () => {
  for (const h of used) await db.delete(oauthStateUses).where(eq(oauthStateUses.stateHash, h));
});

describe('single-use OAuth state', () => {
  it('accepts a good state once and refuses it the second time', async () => {
    const state = generateOAuthState('user-single-use');
    used.push(hash(state));
    expect(await consumeOAuthState(db, state, 'user-single-use')).toBe(true);
    expect(await consumeOAuthState(db, state, 'user-single-use')).toBe(false);
  });

  it('does not spend a state that fails verification', async () => {
    const state = generateOAuthState('user-a');
    used.push(hash(state));
    expect(await consumeOAuthState(db, state, 'user-b')).toBe(false);
    expect(await consumeOAuthState(db, state, 'user-a')).toBe(true);
  });

  it('forgets used states after an hour', async () => {
    const old = `old-${Date.now()}`;
    await db.insert(oauthStateUses).values({ stateHash: old, usedAt: new Date(Date.now() - 2 * 3600_000) });
    const state = generateOAuthState('user-gc');
    used.push(hash(state));
    await consumeOAuthState(db, state, 'user-gc');
    expect(await db.select().from(oauthStateUses).where(eq(oauthStateUses.stateHash, old))).toEqual([]);
  });
});
