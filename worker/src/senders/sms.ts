import { decryptSecret } from '../db/index.js';

export async function sendSmsMessage(
  accountSid: string,
  encryptedAuthToken: string,
  fromNumber: string,
  toNumber: string,
  payload: { title: string; text: string },
  orgName?: string,
  alphaSenderId?: string | null
): Promise<{ messageId: string }> {
  const authToken = decryptSecret(encryptedAuthToken);
  const prefix = orgName ? `[${orgName}] ` : '';
  const body = (prefix + [payload.title, payload.text].filter(Boolean).join('\n\n')).slice(0, 1600);

  // Alphanumeric sender IDs are not supported for US numbers (+1); use dedicated/default number instead.
  const isUSNumber = toNumber.startsWith('+1');
  const from = (!isUSNumber && alphaSenderId) ? alphaSenderId : fromNumber;

  const creds = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${creds}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ From: from, To: toNumber, Body: body }).toString(),
    }
  );

  if (!res.ok) {
    const data = (await res.json().catch(() => ({ message: res.statusText }))) as { message?: string };
    throw new Error(`Twilio SMS error ${res.status}: ${data.message ?? res.statusText}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  return { messageId: String(data['sid'] ?? '') };
}
