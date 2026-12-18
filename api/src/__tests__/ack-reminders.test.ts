import { describe, it, expect, vi, beforeEach } from 'vitest';

const { sendEmail } = vi.hoisted(() => ({ sendEmail: vi.fn() }));
vi.mock('../services/mailer.js', () => ({ sendEmail }));

import { sendAckReminders, type PendingAck } from '../services/ack-reminders.js';

const row = (over: Partial<PendingAck>): PendingAck =>
  ({ partnerName: 'Acme', ackToken: 't1', partnerMeta: { contactEmail: 'a@example.com' }, ...over }) as PendingAck;

beforeEach(() => sendEmail.mockReset());

describe('sendAckReminders', () => {
  it('counts only the sends the mailer accepted', async () => {
    sendEmail
      .mockResolvedValueOnce('id-1')
      .mockRejectedValueOnce(new Error('refused'))
      .mockRejectedValueOnce(new Error('network'));
    const rows = [row({}), row({ ackToken: 't2' }), row({ ackToken: 't3' })];
    expect(await sendAckReminders(rows)).toBe(1);
    expect(sendEmail).toHaveBeenCalledTimes(3);
  });

  it('skips partners with no confirmation link or no email on file', async () => {
    const rows = [row({ ackToken: null }), row({ partnerMeta: {} }), row({ partnerMeta: null })];
    expect(await sendAckReminders(rows)).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('sends to the partner contact with the confirmation link', async () => {
    sendEmail.mockResolvedValue('id');
    await sendAckReminders([row({})]);
    const payload = sendEmail.mock.calls[0]![0] as { to: string; text: string };
    expect(payload.to).toBe('a@example.com');
    expect(payload.text).toContain('/ack/t1');
  });
});
