/** POST /webhooks/resend: the address registered with the first provider before provider names were in the path. */

import { Hono } from 'hono';
import { handleEmailWebhook } from './email-webhook.js';

export const resendWebhookRoute = new Hono();

resendWebhookRoute.post('/resend', (c) => handleEmailWebhook(c, 'resend'));
