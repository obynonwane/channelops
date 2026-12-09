import { UnrecoverableError } from 'bullmq';

/** The platform says the channel, the group or the connection is gone. Retrying cannot help. */
export class DeadChannelError extends UnrecoverableError {
  constructor(
    message: string,
    /** `connection` when the token itself no longer works, so every channel on it is affected. */
    readonly scope: 'channel' | 'connection' = 'channel',
  ) {
    super(message);
  }
}

export const isDeadChannel = (err: unknown): err is DeadChannelError => err instanceof DeadChannelError;

const CONNECTION_CODES = new Set(['account_inactive', 'token_revoked', 'invalid_auth']);

const SLACK_RECONNECT = 'Slack no longer accepts this connection. Connect Slack again to send here.';

const SLACK_REASONS: Record<string, string> = {
  channel_not_found: 'Slack could not find this channel. It may have been deleted. Connect it again to send here.',
  is_archived: 'This Slack channel is archived. Unarchive it, or pick another channel.',
  not_in_channel: 'The app is not in this Slack channel. Add it to the channel to send here.',
  account_inactive: SLACK_RECONNECT,
  token_revoked: SLACK_RECONNECT,
  invalid_auth: SLACK_RECONNECT,
};

export function deadSlackChannel(code: string | undefined): DeadChannelError | null {
  const reason = code ? SLACK_REASONS[code] : undefined;
  return reason ? new DeadChannelError(reason, CONNECTION_CODES.has(code!) ? 'connection' : 'channel') : null;
}

export function deadTelegramChat(status: number, description: string): DeadChannelError | null {
  const text = description.toLowerCase();
  if (text.includes('upgraded to a supergroup')) {
    return new DeadChannelError(
      'This Telegram group became a supergroup and has a new address. Connect it again to send here.',
    );
  }
  if (status === 401) {
    return new DeadChannelError(
      'Telegram no longer accepts this bot. Connect Telegram again to send here.',
      'connection',
    );
  }
  if (status === 403 && /kicked|blocked|not a member|deactivated|was deleted/.test(text)) {
    return new DeadChannelError('The bot was removed from this Telegram group or blocked. Add it again to send here.');
  }
  if (text.includes('chat not found')) {
    return new DeadChannelError(
      'Telegram could not find this chat. It may have been deleted. Connect it again to send here.',
    );
  }
  return null;
}
