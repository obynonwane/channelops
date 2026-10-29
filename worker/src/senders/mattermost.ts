export async function sendMattermostMessage(
  webhookUrl: string,
  payload: { title: string; text: string; attachmentUrls?: string[] }
): Promise<{ messageId: string }> {
  const attachmentText = payload.attachmentUrls && payload.attachmentUrls.length > 0
    ? '\n\nAttachments:\n' + payload.attachmentUrls.join('\n')
    : '';
  const text = (payload.title
    ? `#### ${payload.title}\n\n${payload.text}`
    : payload.text) + attachmentText;

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, username: process.env['APP_NAME'] ?? 'ChannelOps' }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Mattermost send error ${res.status}: ${body}`);
  }

  return { messageId: `mm-${Date.now()}` };
}
