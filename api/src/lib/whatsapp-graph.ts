const DEFAULT_VERSION = 'v27.0';

export function graphApiBase(): string {
  const version = process.env['WHATSAPP_GRAPH_VERSION']?.trim() || DEFAULT_VERSION;
  return `https://graph.facebook.com/${version}`;
}

/** What a customer reads when Meta refuses something. The raw Meta text stays in the log. */
export function metaReason(code: number | undefined, status?: number): string {
  if (code === 190 || status === 401) return 'WhatsApp no longer accepts the saved access. Reconnect the number.';
  if (code === 132001 || code === 132015 || code === 132016)
    return 'The notification message is not approved, or was paused by WhatsApp. Create a new one in Settings → WhatsApp templates.';
  if (code === 132000 || code === 132012)
    return 'The notification message did not match its template. Create it again from the button.';
  if (code === 131026) return 'This number cannot receive WhatsApp messages.';
  if (code === 131047)
    return 'This person has not written in the last 24 hours, so only the notification message can be sent.';
  return 'WhatsApp refused the message. Try again, or check the number’s status in Meta.';
}

type MetaErrorBody = { error?: { message?: unknown; code?: unknown; error_user_msg?: unknown } };

/** The code and the text Meta gave in a failed answer. */
export async function readMetaError(
  res: Response,
): Promise<{ code: number | undefined; text: string; userText: string | undefined }> {
  const body = (await res.json().catch(() => ({}))) as MetaErrorBody;
  const code = typeof body.error?.code === 'number' ? body.error.code : undefined;
  const userText = typeof body.error?.error_user_msg === 'string' ? body.error.error_user_msg : undefined;
  return { code, text: String(userText ?? body.error?.message ?? res.status), userText };
}
