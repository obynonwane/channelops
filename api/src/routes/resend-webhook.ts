/** POST /webhooks/resend: an alias of /webhooks/email/resend, kept so a webhook already registered keeps working. */

import { Hono } from 'hono';
import { handleEmailWebhook } from './email-webhook.js';

export const resendWebhookRoute = new Hono();

resendWebhookRoute.post('/resend', (c) => handleEmailWebhook(c, 'resend'));
