/**
 * Public URL of the ChannelOps WEB app, used for links in emails and alerts
 * (unsubscribe, settings, dashboards). Tracked and confirmation links use apiPublicUrl().
 *
 * Reads WEB_APP_URL first. Falls back to APP_URL for existing deployments that
 * set it to the web app's URL. Note that the API uses APP_URL for its own URL,
 * so when the API and worker share one env file, set WEB_APP_URL on the worker.
 */
export function webAppUrl(fallback = 'https://app.channelops.io'): string {
  return process.env['WEB_APP_URL'] || process.env['APP_URL'] || fallback;
}

/**
 * Public URL of the ChannelOps API. Tracked links (/c/<code>) and confirmation links (/ack/<token>) are served by the API,
 * so they are built from this and not from webAppUrl(). Reads APP_URL (the API's own address). Without it the link falls
 * back to the web address, which is what older setups, where one address served both, already used.
 */
export function apiPublicUrl(): string {
  return (process.env['APP_URL'] || webAppUrl()).replace(/\/+$/, '');
}
