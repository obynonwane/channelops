/**
 * Public base URL of this API service, used to build OAuth redirect URIs and
 * webhook URLs (Slack, Discord, Telegram).
 *
 * Reads APP_URL (documented as the API's own public URL). Falls back to the
 * legacy NEXT_PUBLIC_API_URL, which older deployments set for this purpose even
 * though that name is meant for browser code.
 */
export function apiPublicUrl(): string {
  return process.env['APP_URL'] || process.env['NEXT_PUBLIC_API_URL'] || 'http://localhost:3001';
}

/** The address a chat server's outgoing webhook calls, e.g. inboundWebhookUrl('mattermost'). */
export function inboundWebhookUrl(platform: string): string {
  return `${apiPublicUrl().replace(/\/+$/, '')}/webhooks/${platform}`;
}
