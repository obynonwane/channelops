/** Admin notification emails follow the preferences each admin saved. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { sendEmail, admins, prefs, lookup } = vi.hoisted(() => ({
  sendEmail: vi.fn(),
  lookup: { fails: false },
  admins: { rows: [] as Array<{ id: string; email: string; name: string }> },
  prefs: { rows: [] as Array<{ userId: string; emailOn: string[] }> },
}));

vi.mock('../services/mailer.js', () => ({ sendEmail }));
vi.mock('../services/email-templates.js', () => ({ wrapEmail: () => '<p>x</p>' }));
vi.mock('../db/index.js', () => ({
  createDb: () => ({
    query: {
      orgs: { findFirst: async () => ({ name: 'Acme', displayName: null }) },
      notificationPreferences: {
        findMany: async () => {
          if (lookup.fails) throw new Error('database down');
          return prefs.rows;
        },
      },
    },
    select: () => ({ from: () => ({ where: async () => admins.rows }) }),
  }),
  users: {},
  orgs: {},
  notificationPreferences: {},
}));

import { notifyOrgAdmins } from '../lib/notify-org.js';

const recipients = () => sendEmail.mock.calls.map((c) => (c[0] as { to: string }).to).sort();

beforeEach(() => {
  vi.clearAllMocks();
  lookup.fails = false;
  vi.stubEnv('DATABASE_URL', 'postgres://x');
  sendEmail.mockResolvedValue(undefined);
  admins.rows = [
    { id: 'u1', email: 'a@example.com', name: 'A' },
    { id: 'u2', email: 'b@example.com', name: 'B' },
    { id: 'u3', email: 'c@example.com', name: 'C' },
  ];
  prefs.rows = [
    { userId: 'u1', emailOn: ['send_failed'] },
    { userId: 'u2', emailOn: ['channel_disconnected'] },
  ];
});

describe('notifyOrgAdmins with an event', () => {
  it('sends to admins who switched the event on, and to those who never saved preferences', async () => {
    await notifyOrgAdmins('org-1', 'Subject', 'Heading\n\nBody', 'send_failed');
    expect(recipients()).toEqual(['a@example.com', 'c@example.com']);
  });

  it('skips an admin who switched every email off', async () => {
    prefs.rows = [{ userId: 'u1', emailOn: [] }];
    await notifyOrgAdmins('org-1', 'Subject', 'Heading', 'channel_disconnected');
    expect(recipients()).toEqual(['b@example.com', 'c@example.com']);
  });

  it('sends nothing when every admin switched the event off', async () => {
    prefs.rows = admins.rows.map((a) => ({ userId: a.id, emailOn: [] }));
    await notifyOrgAdmins('org-1', 'Subject', 'Heading', 'send_failed');
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe('notifyOrgAdmins when the preferences cannot be read', () => {
  it('still tells every admin, so an alert is never lost to a lookup failure', async () => {
    lookup.fails = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await notifyOrgAdmins('org-1', 'Subject', 'Heading', 'channel_disconnected');
    expect(recipients()).toEqual(['a@example.com', 'b@example.com', 'c@example.com']);
  });
});

describe('notifyOrgAdmins without an event', () => {
  it('sends to every admin whatever they saved, as trial and agent notices always have', async () => {
    prefs.rows = admins.rows.map((a) => ({ userId: a.id, emailOn: [] }));
    await notifyOrgAdmins('org-1', 'Subject', 'Heading');
    expect(recipients()).toEqual(['a@example.com', 'b@example.com', 'c@example.com']);
  });
});
