import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';

const { sendEmail } = vi.hoisted(() => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../services/mailer.js', () => ({ sendEmail }));
vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { app } from '../app.js';
import { getDb } from '../database.js';
import { baUser, baSession, users, orgs, spaces, spaceMembers } from '../db/index.js';

const WEB_URL = 'https://app.example.test';
const EMAIL = `welcome-link-${Date.now()}@example.com`;

interface Sent {
  to: string;
  subject: string;
  html: string;
  text: string;
}

async function welcomeMail(): Promise<Sent> {
  for (let i = 0; i < 100; i++) {
    const call = sendEmail.mock.calls
      .map((c) => c[0] as Sent)
      .find((m) => m.to === EMAIL && /^Welcome/.test(m.subject));
    if (call) return call;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('welcome email was not sent');
}

describe('welcome email link', () => {
  let mail: Sent;

  beforeAll(async () => {
    vi.stubEnv('WEB_APP_URL', WEB_URL);
    const res = await app.fetch(
      new Request('http://localhost/api/auth/sign-up/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.9.0.1' },
        body: JSON.stringify({
          email: EMAIL,
          password: 'Test!Password1234',
          name: 'Wendy Link',
          firstName: 'Wendy',
          lastName: 'Link',
        }),
      }),
    );
    expect(res.status).toBe(200);
    mail = await welcomeMail();
  }, 40000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    const db = getDb();
    const row = await db.query.users.findFirst({ where: eq(users.email, EMAIL) });
    if (row?.orgId) {
      await db.delete(spaceMembers).where(eq(spaceMembers.userId, row.id));
      await db.delete(spaces).where(eq(spaces.orgId, row.orgId));
      await db.delete(users).where(eq(users.orgId, row.orgId));
      await db.delete(orgs).where(eq(orgs.id, row.orgId));
    }
    const ba = await db.query.baUser.findFirst({ where: eq(baUser.email, EMAIL) });
    if (ba) {
      await db.delete(baSession).where(eq(baSession.userId, ba.id));
      await db.delete(baUser).where(eq(baUser.id, ba.id));
    }
  });

  it('the button opens the dashboard, not the landing page', () => {
    expect(mail.html).toMatch(new RegExp(`href="${WEB_URL}/dashboard"[^>]*>Open dashboard<`));
  });

  it('the plain-text version links to the dashboard too', () => {
    expect(mail.text).toContain(`Open the dashboard at ${WEB_URL}/dashboard\n`);
  });
});
