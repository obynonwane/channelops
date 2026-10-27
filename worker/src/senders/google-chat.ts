import crypto from 'node:crypto';

export async function sendGoogleChatMessage(
  webhookUrl: string,
  payload: { title: string; text: string }
): Promise<{ messageId: string }> {
  const text = payload.title
    ? `**${payload.title}**\n\n${payload.text}`
    : payload.text;

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Chat send error ${res.status}: ${body}`);
  }

  // Google Chat webhooks return the message object but without a stable ID in all cases
  return { messageId: crypto.randomUUID() };
}
