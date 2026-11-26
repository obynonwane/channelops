/**
 * The public URL of the WEB app (Next.js frontend), no trailing slash.
 * Use for anything a person opens in a browser: dashboard links in emails, invite and portal links,
 * post-OAuth redirects, CORS / trusted origins.
 *
 * Not the same as the API's own URL (OAuth callbacks, inbound webhooks): that is apiPublicUrl() / APP_URL.
 * WEB_APP_URL is the canonical name; NEXT_PUBLIC_APP_URL and APP_URL are older fallbacks that keep
 * single-origin and local setups working.
 */
export function webAppUrl(fallback = 'http://localhost:3000'): string {
  const value =
    process.env['WEB_APP_URL'] ||
    process.env['NEXT_PUBLIC_APP_URL'] ||
    process.env['APP_URL'] ||
    fallback;
  return value.replace(/\/+$/, '');
}
