import { Hono } from 'hono';
import { getAppName } from '../repositories/system-settings.js';

export const publicBrandingRoute = new Hono();

/**
 * GET /api/public/branding
 * The platform name, so the web app can show it without hardcoding. No login: appName is not sensitive.
 * This is deliberately NOT /api/branding. That address belongs to the signed-in organisation branding
 * settings (routes/branding.ts), and a public handler on the same path would shadow it.
 */
publicBrandingRoute.get('/', async (c) => {
  const appName = await getAppName();
  return c.json({ appName });
});
