/** The organisation a message is sent for reaches the provider as its tenant. Requires a live DATABASE_URL. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendEmail } from '../services/mailer.js';
import { getEmailProvider } from '../services/email-providers/registry.js';
import { sendInviteEmail } from '../services/invite-email.js';

beforeEach(() => vi.stubEnv('EMAIL_PROVIDER', 'fake'));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('sendEmail and the tenant', () => {
  it('names the organisation to the provider when one is given', async () => {
    const send = vi.spyOn(getEmailProvider('fake'), 'send');
    await sendEmail({ to: 'a@example.com', subject: 'Hi', text: 'x', plain: true }, { tenant: 'org-1' });
    expect(send.mock.calls[0]![1]).toEqual({ tenant: 'org-1' });
  });

  it('names no tenant for platform mail', async () => {
    const send = vi.spyOn(getEmailProvider('fake'), 'send');
    await sendEmail({ to: 'a@example.com', subject: 'Hi', text: 'x', plain: true });
    expect(send.mock.calls[0]![1]).toBeUndefined();
  });
});

describe('an invite and the tenant', () => {
  const invite = { to: 'a@example.com', orgName: 'Acme', inviterName: 'Bo', spaces: [], token: 't1' };

  it('names the organisation when the invite goes out from its own sending domain', async () => {
    const send = vi.spyOn(getEmailProvider('fake'), 'send');
    await sendInviteEmail({ ...invite, fromEmail: 'news@acme.example', fromProvider: 'ses', orgId: 'org-1' });
    expect(send.mock.calls[0]![1]).toEqual({ tenant: 'org-1' });
  });

  it('names no tenant for an invite sent from the platform address', async () => {
    const send = vi.spyOn(getEmailProvider('fake'), 'send');
    await sendInviteEmail({ ...invite, orgId: 'org-1' });
    expect(send.mock.calls[0]![1]).toBeUndefined();
  });
});
