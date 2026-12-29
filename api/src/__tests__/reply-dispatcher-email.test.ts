import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';

const sendEmail = vi.fn().mockResolvedValue('sent-1');
const isEmailBlocked = vi.fn();
const findReplyContext = vi.fn();

const sendingFor = vi.fn();
vi.mock('../services/mailer.js', () => ({ sendEmail }));
vi.mock('../services/sending-identity.js', () => ({ sendingFor }));
vi.mock('../repositories/block-list.js', () => ({ isEmailBlocked }));
vi.mock('../repositories/inbound-emails.js', () => ({ findReplyContext }));
vi.mock('../services/can-send.js', () => ({
  assertCanSend: vi.fn().mockResolvedValue(undefined),
  readOnlyMessage: vi.fn().mockResolvedValue(null),
  sendFailure: (err: unknown) => ({ body: { error: String(err) }, status: 400 }),
  READ_ONLY_MESSAGE: 'read only',
}));

const { dispatchReply, answerSubject } = await import('../services/reply-dispatcher.js');

const db = {
  query: {
    monitoredMessages: { findFirst: vi.fn().mockResolvedValue({ id: 'm1', channelId: 'c1', externalMsgId: 'x' }) },
    channels: {
      findFirst: vi
        .fn()
        .mockResolvedValue({ id: 'c1', platform: 'email', externalId: 'ada@example.com', platformConnectionId: 'p1' }),
    },
    platformConnections: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'p1',
        meta: { token: encryptSecret('x'), fromEmail: 'news@acme.example', fromName: 'Acme' },
      }),
    },
  },
} as unknown as Db;

beforeEach(() => {
  sendEmail.mockClear();
  sendingFor.mockReset().mockResolvedValue({});
  isEmailBlocked.mockReset().mockResolvedValue(false);
  findReplyContext.mockReset();
});

describe('answering an email conversation', () => {
  it("sends on the partner's own thread: Re: subject, their message id, and the same reply address", async () => {
    findReplyContext.mockResolvedValue({
      messageId: '<partner-1@example.com>',
      subject: 'Q4 update',
      token: 'abcdefghijklmnopqrstuv',
      replyDomain: 'inbound.acme.test',
    });
    await dispatchReply(db, 'm1', 'org-1', 'Thanks, noted.');
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'ada@example.com',
        subject: 'Re: Q4 update',
        text: 'Thanks, noted.',
        replyTo: 'r+abcdefghijklmnopqrstuv@inbound.acme.test',
        headers: { 'In-Reply-To': '<partner-1@example.com>', References: '<partner-1@example.com>' },
      }),
      {},
    );
    expect(findReplyContext).toHaveBeenCalledWith(expect.anything(), 'org-1', 'm1');
  });

  it('keeps the old plain reply when the conversation has no email thread', async () => {
    findReplyContext.mockResolvedValue(null);
    await dispatchReply(db, 'm1', 'org-1', 'Hello');
    const sent = sendEmail.mock.calls[0]![0] as Record<string, unknown>;
    expect(sent).toMatchObject({ subject: 'Reply', to: 'ada@example.com' });
    expect(sent).not.toHaveProperty('replyTo');
    expect(sent).not.toHaveProperty('headers');
  });

  it('sends nothing and says why in plain words when the address cannot receive email', async () => {
    isEmailBlocked.mockResolvedValue(true);
    await expect(dispatchReply(db, 'm1', 'org-1', 'Hello')).rejects.toThrow(/cannot receive email/);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('sends through the provider that holds the sending domain and names the organisation', async () => {
    sendingFor.mockResolvedValue({ provider: 'ses', tenant: 'org-1' });
    await dispatchReply(db, 'm1', 'org-1', 'Hello');
    expect(sendingFor).toHaveBeenCalledWith(db, 'org-1', 'news@acme.example');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'ada@example.com' }), {
      provider: 'ses',
      tenant: 'org-1',
    });
  });

  it('sends as platform mail when the address is not on a verified domain of the organisation', async () => {
    await dispatchReply(db, 'm1', 'org-1', 'Hello');
    expect(sendEmail.mock.calls[0]![1]).toEqual({});
  });

  it('puts Re: on the subject once', () => {
    expect(answerSubject('Q4')).toBe('Re: Q4');
    expect(answerSubject('RE: Q4')).toBe('RE: Q4');
    expect(answerSubject('  ')).toBe('Re: your message');
  });
});
