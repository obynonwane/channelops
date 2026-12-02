/**
 * Rocket.Chat sender — posts via the Rocket.Chat REST API using a bot token + user ID.
 */
import { safeFetch } from '../lib/safe-fetch.js';

export async function sendRocketchatMessage(
  botToken: string,
  payload: { title: string; text: string; attachmentUrls?: string[] },
  opts?: { serverUrl?: string; channelId?: string; userId?: string },
): Promise<{ messageId: string }> {
  const attachmentText =
    payload.attachmentUrls && payload.attachmentUrls.length > 0
      ? '\n\nAttachments:\n' + payload.attachmentUrls.join('\n')
      : '';
  const text = (payload.title ? `**${payload.title}**\n\n${payload.text}` : payload.text) + attachmentText;

  const serverUrl = (opts?.serverUrl ?? '').replace(/\/$/, '');
  const channelId = opts?.channelId ?? '';
  const userId = opts?.userId ?? '';

  if (!serverUrl || !channelId) {
    // Fallback for legacy connections: treat botToken as incoming webhook URL
    const res = await safeFetch(botToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, username: process.env['APP_NAME'] ?? 'ChannelOps' }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Rocket.Chat send error ${res.status}: ${body}`);
    }
    return { messageId: `rc-${Date.now()}` };
  }

  const res = await safeFetch(`${serverUrl}/api/v1/chat.postMessage`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Auth-Token': botToken,
      'X-User-Id': userId,
    },
    body: JSON.stringify({ roomId: channelId, text }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Rocket.Chat send error ${res.status}: ${body}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const msgData = data['message'] as Record<string, unknown> | undefined;
  return { messageId: String(msgData?.['_id'] ?? `rc-${Date.now()}`) };
}
