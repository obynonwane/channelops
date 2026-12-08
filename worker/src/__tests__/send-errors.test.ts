import { describe, it, expect } from 'vitest';
import { UnrecoverableError } from 'bullmq';
import { DeadChannelError, deadSlackChannel, deadTelegramChat, isDeadChannel } from '../lib/send-errors.js';

describe('deadSlackChannel', () => {
  it.each(['channel_not_found', 'is_archived', 'not_in_channel', 'account_inactive', 'token_revoked', 'invalid_auth'])(
    'treats %s as a channel that is gone',
    (code) => {
      const err = deadSlackChannel(code);
      expect(err).toBeInstanceOf(DeadChannelError);
      expect(err!.message).not.toContain(code);
    },
  );

  it('gives a plain reason for an archived channel', () => {
    expect(deadSlackChannel('is_archived')!.message).toContain('archived');
  });

  it('does not treat other Slack errors as a gone channel', () => {
    expect(deadSlackChannel('ratelimited')).toBeNull();
    expect(deadSlackChannel(undefined)).toBeNull();
  });
});

describe('deadTelegramChat', () => {
  it('treats a 403 as the bot being removed or blocked', () => {
    expect(deadTelegramChat(403, 'Forbidden: bot was kicked from the group chat')!.message).toContain('removed');
  });

  it('does not treat a 403 about missing rights as a bot that was removed', () => {
    expect(deadTelegramChat(403, 'Forbidden: not enough rights to send text messages to the chat')).toBeNull();
  });

  it('treats "chat not found" as a chat that is gone', () => {
    expect(deadTelegramChat(400, 'Bad Request: chat not found')).toBeInstanceOf(DeadChannelError);
  });

  it('explains a group that became a supergroup', () => {
    const err = deadTelegramChat(400, 'Bad Request: group chat was upgraded to a supergroup chat');
    expect(err!.message).toContain('supergroup');
  });

  it('does not treat a formatting error or a rate limit as a gone chat', () => {
    expect(deadTelegramChat(400, "Bad Request: can't parse entities")).toBeNull();
    expect(deadTelegramChat(429, 'Too Many Requests')).toBeNull();
  });
});

describe('scope of a gone channel', () => {
  it.each(['token_revoked', 'invalid_auth', 'account_inactive'])('%s is about the whole connection', (code) => {
    expect(deadSlackChannel(code)!.scope).toBe('connection');
  });

  it.each(['channel_not_found', 'is_archived', 'not_in_channel'])('%s is about the one channel', (code) => {
    expect(deadSlackChannel(code)!.scope).toBe('channel');
  });

  it('a Telegram chat is always about the one channel', () => {
    expect(deadTelegramChat(403, 'Forbidden: bot was kicked')!.scope).toBe('channel');
  });
});

describe('DeadChannelError', () => {
  it('stops BullMQ from retrying the job', () => {
    expect(new DeadChannelError('gone')).toBeInstanceOf(UnrecoverableError);
    expect(isDeadChannel(new DeadChannelError('gone'))).toBe(true);
    expect(isDeadChannel(new Error('gone'))).toBe(false);
  });
});
