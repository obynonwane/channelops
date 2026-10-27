export async function sendEmailMessage(
  fromEmail: string,
  fromName: string,
  toEmail: string,
  payload: { title: string; text: string }
): Promise<{ messageId: string }> {
  const apiKey = process.env['RESEND_API_KEY'];
  if (!apiKey) throw new Error('RESEND_API_KEY is not set');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: `${fromName} <${fromEmail}>`,
      to: [toEmail],
      subject: payload.title || '(no subject)',
      text: payload.text,
    }),
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => ({ message: res.statusText }))) as { message?: string };
    throw new Error(`Resend error ${res.status}: ${data.message ?? res.statusText}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  return { messageId: String(data['id'] ?? '') };
}
