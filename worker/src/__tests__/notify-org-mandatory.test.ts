/** A mandatory admin notification ignores the saved preferences, and can include people who are not admins. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { sendEmail, admins, prefs, whereArg } = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  admins: { rows: [] as Array<{ id: string; email: string; name: string }> },
  prefs: { rows: [] as Array<{ userId: string; emailOn: string[] }> },
  whereArg: { value: undefined as unknown },
}));

vi.mock('../services/mailer.js', () => ({ sendEmail }));
vi.mock('../services/email-templates.js', () => ({ wrapEmail: () => '<p>x</p>' }));
vi.mock('../db/index.js', () => ({
  createDb: () => ({
    query: {
      orgs: { findFirst: async () => ({ name: 'Acme', displayName: null }) },
      notificationPreferences: { findMany: async () => prefs.rows },
    },
    select: () => ({
      from: () => ({
        where: async (condition: unknown) => {
          whereArg.value = condition;
          return admins.rows;
        },
      }),
    }),
  }),
  users: { id: 'users.id', orgId: 'users.orgId', orgRole: 'users.orgRole', email: 'users.email' },
  orgs: {},
  notificationPreferences: {},
}));

import { notifyOrgAdmins } from '../lib/notify-org.js';

const recipients = () => sendEmail.mock.calls.map((c) => (c[0] as { to: string }).to).sort();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('DATABASE_URL', 'postgres://x');
  sendEmail.mockResolvedValue(undefined);
  admins.rows = [
    { id: 'u1', email: 'a@example.com', name: 'A' },
    { id: 'u2', email: 'b@example.com', name: 'B' },
  ];
  prefs.rows = [
    { userId: 'u1', emailOn: [] },
    { userId: 'u2', emailOn: ['channel_disconnected'] },
  ];
});

describe('notifyOrgAdmins with the mandatory option', () => {
  it('sends to every admin even when they switched the event off', async () => {
    await notifyOrgAdmins('org-1', 'Subject', 'Heading', 'send_failed', { mandatory: true });
    expect(recipients()).toEqual(['a@example.com', 'b@example.com']);
  });

  it('without the option still follows the preferences', async () => {
    await notifyOrgAdmins('org-1', 'Subject', 'Heading', 'send_failed');
    expect(recipients()).toEqual([]);
  });

  it('asks for the extra people in the same query as the admins', async () => {
    await notifyOrgAdmins('org-1', 'Subject', 'Heading', undefined, { mandatory: true, alsoUserIds: ['payer-9'] });
    expect(JSON.stringify(whereArg.value)).toContain('payer-9');
  });
});
