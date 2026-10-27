import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export type ExportRequest = {
  id: string;
  status: 'pending' | 'ready' | 'failed';
  requestedAt: string;
  readyAt: string | null;
  downloadUrl: string | null;
  includedData: string[];
};

export const exportRoute = new Hono<HonoEnv>();

exportRoute.use(orgContext);

exportRoute.get('/', async c => {
  return c.json({ exports: [] as ExportRequest[] });
});

const requestSchema = z.object({
  format: z.enum(['csv', 'json']).default('csv'),
});

exportRoute.post('/', zValidator('json', requestSchema), async c => {
  const now = new Date();
  const readyAt = new Date(now.getTime() + 5 * 60 * 1000);

  const exportReq: ExportRequest = {
    id: crypto.randomUUID(),
    status: 'pending',
    requestedAt: now.toISOString(),
    readyAt: readyAt.toISOString(),
    downloadUrl: null,
    includedData: [
      'Announcements & delivery logs',
      'Contact lists (email, phone)',
      'Audit log',
      'Reminder history & acknowledgments',
    ],
  };

  return c.json({ exportId: exportReq.id, estimatedReadyAt: exportReq.readyAt }, 201);
});

exportRoute.get('/:id/download', async c => {
  return c.json({ error: 'Export not yet ready' }, 404);
});
