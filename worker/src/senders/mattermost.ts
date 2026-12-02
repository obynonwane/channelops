/**
 * Mattermost sender — posts via the Mattermost REST API using a bot token.
 * The bot must be a member of the target channel.
 */
import { safeFetch } from '../lib/safe-fetch.js';

export async function sendMattermostMessage(
  botToken: string,
  payload: { title: string; text: string; attachmentUrls?: string[] },
  opts?: { serverUrl?: string; channelId?: string },
): Promise<{ messageId: string }> {
  const attachmentText =
    payload.attachmentUrls && payload.attachmentUrls.length > 0
      ? '\n\nAttachments:\n' + payload.attachmentUrls.join('\n')
      : '';
  const message = (payload.title ? `#### ${payload.title}\n\n${payload.text}` : payload.text) + attachmentText;

  const serverUrl = (opts?.serverUrl ?? '').replace(/\/$/, '');
  const channelId = opts?.channelId ?? '';

  if (!serverUrl || !channelId) {
    // Fallback for legacy connections: treat botToken as incoming webhook URL
    const res = await safeFetch(botToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: message, username: process.env['APP_NAME'] ?? 'ChannelOps' }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Mattermost send error ${res.status}: ${body}`);
    }
    return { messageId: `mm-${Date.now()}` };
  }

  const res = await safeFetch(`${serverUrl}/api/v4/posts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${botToken}`,
    },
    body: JSON.stringify({ channel_id: channelId, message }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Mattermost send error ${res.status}: ${body}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  return { messageId: String(data['id'] ?? `mm-${Date.now()}`) };
}
