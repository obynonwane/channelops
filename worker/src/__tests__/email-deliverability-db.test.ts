import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';

const mail = vi.hoisted(() => vi.fn(async () => 'id'));
vi.mock('../services/mailer.js', () => ({ sendEmail: mail }));

const url = process.env['DATABASE_URL'] ?? '';
const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);

describe.skipIf(!local)('the deliverability job against a real database', () => {
  let schema: typeof import('../db/index.js');
  let db: ReturnType<typeof import('../db/index.js').createDb>;
  let a = '';
  let b = '';

  const today = () => new Date().toISOString().slice(0, 10);

  async function seed(orgId: string, sends: number, hard: number, complaints: number) {
    await db.delete(schema.emailDailySends).where(eq(schema.emailDailySends.orgId, orgId));
    await db.delete(schema.emailBounces).where(eq(schema.emailBounces.orgId, orgId));
    await db.insert(schema.emailDailySends).values({ orgId, domain: 'x.example', day: today(), sent: sends });
    const rows = [
      ...Array.from({ length: hard }, () => ({ orgId, email: 'h@x.test', bounceType: 'hard' })),
      ...Array.from({ length: complaints }, () => ({ orgId, email: 'c@x.test', bounceType: 'complaint' })),
    ];
    if (rows.length > 0) await db.insert(schema.emailBounces).values(rows);
  }

  const setting = (key: string, value: string) =>
    db
      .insert(schema.systemSettings)
      .values({ key, value, description: 'test' })
      .onConflictDoUpdate({ target: schema.systemSettings.key, set: { value } });

  const orgRow = async (id: string) => (await db.select().from(schema.orgs).where(eq(schema.orgs.id, id)))[0]!;
  const alerts = (id: string) =>
    db.select().from(schema.emailDeliverabilityAlerts).where(eq(schema.emailDeliverabilityAlerts.orgId, id));

  beforeAll(async () => {
    schema = await import('../db/index.js');
    db = schema.createDb(url);
    const made = await db
      .insert(schema.orgs)
      .values([
        { name: 'deliv a', slug: `deliv-a-${Date.now()}` },
        { name: 'deliv b', slug: `deliv-b-${Date.now()}` },
      ])
      .returning({ id: schema.orgs.id });
    a = made[0]!.id;
    b = made[1]!.id;
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await db.delete(schema.emailDeliverabilityAlerts).where(inArray(schema.emailDeliverabilityAlerts.orgId, [a, b]));
    await db
      .update(schema.orgs)
      .set({ emailPausedAt: null, emailPausedReason: null })
      .where(inArray(schema.orgs.id, [a, b]));
    await setting('email_alert_auto_pause', 'true');
    await setting('email_alert_recipients', 'staff@x.test');
    await seed(a, 1000, 0, 0);
    await seed(b, 1000, 0, 0);
  });

  afterAll(async () => {
    await setting('email_alert_recipients', '');
    await db.delete(schema.orgs).where(inArray(schema.orgs.id, [a, b]));
  });

  const run = async () => (await import('../processors/email-deliverability.js')).processEmailDeliverability();

  it('raises a warning at the warn rate, without pausing, and emails staff', async () => {
    await seed(a, 1000, 25, 0);
    await run();
    const found = await alerts(a);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ level: 'warn', kind: 'bounce' });
    expect((await orgRow(a)).emailPausedAt).toBeNull();
    expect(mail).toHaveBeenCalledTimes(1);
  });

  it('pauses at the pause rate and says why', async () => {
    await seed(a, 1000, 0, 5);
    await run();
    expect((await alerts(a)).map((x) => x.level)).toEqual(['pause']);
    const org = await orgRow(a);
    expect(org.emailPausedAt).not.toBeNull();
    expect(org.emailPausedReason).toMatch(/reported as spam/);
  });

  it('only warns when staff turned auto-pause off', async () => {
    await setting('email_alert_auto_pause', 'false');
    await seed(a, 1000, 0, 5);
    await run();
    expect((await alerts(a)).map((x) => x.level)).toEqual(['pause']);
    expect((await orgRow(a)).emailPausedAt).toBeNull();
  });

  it('judges nothing under the minimum number of sends', async () => {
    await seed(a, 50, 40, 0);
    await run();
    expect(await alerts(a)).toHaveLength(0);
    expect(mail).not.toHaveBeenCalled();
  });

  it('does not raise the same alert again, and clears it when the rate recovers', async () => {
    await seed(a, 1000, 25, 0);
    await run();
    await run();
    expect(await alerts(a)).toHaveLength(1);
    await seed(a, 1000, 0, 0);
    await run();
    expect((await alerts(a))[0]!.resolvedAt).not.toBeNull();
  });

  it('keeps one organisation’s rates, alerts and pause apart from another’s', async () => {
    await seed(a, 1000, 80, 0);
    await run();
    expect((await orgRow(a)).emailPausedAt).not.toBeNull();
    expect(await alerts(b)).toHaveLength(0);
    expect((await orgRow(b)).emailPausedAt).toBeNull();
  });

  it('does not pause again an organisation staff resumed, while its pause alert is still open', async () => {
    await seed(a, 1000, 80, 0);
    await run();
    await db.update(schema.orgs).set({ emailPausedAt: null, emailPausedReason: null }).where(eq(schema.orgs.id, a));
    await run();
    expect((await orgRow(a)).emailPausedAt).toBeNull();
    expect(await alerts(a)).toHaveLength(1);
  });

  it('clears the alerts of an organisation that has stopped sending', async () => {
    await seed(a, 1000, 25, 0);
    await run();
    await db.delete(schema.emailDailySends).where(eq(schema.emailDailySends.orgId, a));
    await run();
    expect((await alerts(a))[0]!.resolvedAt).not.toBeNull();
  });

  it('leaves one open alert for one problem when a warning grows into a pause', async () => {
    await seed(a, 1000, 25, 0);
    await run();
    await seed(a, 1000, 80, 0);
    await run();
    const open = (await alerts(a)).filter((x) => x.resolvedAt === null);
    expect(open.map((x) => x.level)).toEqual(['pause']);
  });
});
