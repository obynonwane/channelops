import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';

vi.unmock('../lib/email-limit.js');

const url = process.env['DATABASE_URL'] ?? '';
const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);

describe.skipIf(!local)('the daily limit against a real database', () => {
  let orgId = '';
  let db: ReturnType<typeof import('../db/index.js').createDb>;
  let schema: typeof import('../db/index.js');

  beforeAll(async () => {
    schema = await import('../db/index.js');
    db = schema.createDb(url);
    const [org] = await db
      .insert(schema.orgs)
      .values({ name: 'limit test', slug: `limit-test-${Date.now()}` })
      .returning({ id: schema.orgs.id });
    orgId = org!.id;
    await db.insert(schema.systemSettings).values({ key: `email_limit_org_${orgId}`, value: '7', description: 'test' });
  });

  afterAll(async () => {
    await db.delete(schema.systemSettings).where(eq(schema.systemSettings.key, `email_limit_org_${orgId}`));
    await db.delete(schema.orgs).where(eq(schema.orgs.id, orgId));
  });

  it('lets exactly the limit through when many sends run at once', async () => {
    const { withEmailLimit, EmailLimitReached } = await import('../lib/email-limit.js');
    const results = await Promise.all(
      Array.from({ length: 25 }, () =>
        withEmailLimit(db, { orgId, fromEmail: 'hi@race.example', env: 'live' }, async () => 'sent').catch((err) =>
          err instanceof EmailLimitReached ? 'held' : 'error',
        ),
      ),
    );
    expect(results.filter((r) => r === 'sent')).toHaveLength(7);
    expect(results.filter((r) => r === 'held')).toHaveLength(18);
    const [row] = await db.select().from(schema.emailDailySends).where(eq(schema.emailDailySends.orgId, orgId));
    expect(row?.sent).toBe(7);
  });

  it('counts a domain apart from another', async () => {
    const { withEmailLimit } = await import('../lib/email-limit.js');
    await expect(
      withEmailLimit(db, { orgId, fromEmail: 'hi@other.example', env: 'live' }, async () => 'sent'),
    ).resolves.toBe('sent');
  });
});
