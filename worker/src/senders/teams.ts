export async function sendTeamsMessage(
  webhookUrl: string,
  payload: { title: string; text: string },
  branding?: { displayName?: string | null; logoUrl?: string | null }
): Promise<{ messageId: string }> {
  const card = {
    '@type': 'MessageCard',
    '@context': 'http://schema.org/extensions',
    summary: payload.title || payload.text.slice(0, 100),
    themeColor: '0078D4',
    title: payload.title || undefined,
    sections: [
      {
        ...(branding?.displayName && {
          activityTitle: branding.displayName,
          ...(branding.logoUrl && { activityImage: branding.logoUrl }),
        }),
        text: payload.text,
      },
    ],
  };

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(card),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Teams send error ${res.status}: ${body}`);
  }

  // Teams incoming webhooks return '1' on success with no message ID
  return { messageId: `teams-${Date.now()}` };
}
