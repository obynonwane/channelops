import type { Context } from 'hono';
import { getDb } from '../../database.js';
import { disconnectConnection } from '../../services/connection-disconnect.js';
import type { HonoEnv } from '../../hono-types.js';
import type { Platform } from '../../types/index.js';

/** The handler for DELETE /connections/:id on a connector route. Use it after orgContext. */
export function disconnectHandler(platform: Platform) {
  return async (c: Context<HonoEnv>) => {
    const result = await disconnectConnection(getDb(), c.get('orgId'), platform, c.req.param('id') ?? '');
    if (result === 'not_found') return c.json({ error: 'Connection not found' }, 404);
    return c.json({ ok: true });
  };
}
