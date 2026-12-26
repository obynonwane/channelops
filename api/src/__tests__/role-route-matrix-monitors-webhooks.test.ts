/**
 * The role-by-route matrix for the endpoint monitor and outbound webhook routes: each route is called by a person who
 * is not in the Space, a Viewer, a Drafter, an Operator and the Space Admin. Outbound HTTP is stubbed. Requires a
 * live DATABASE_URL.
 */
import { vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { endpointMonitors, outboundWebhooks } from '../db/index.js';
import { fresh, json, roleMatrix } from './helpers/role-matrix.js';

vi.stubGlobal(
  'fetch',
  vi.fn(async () => new Response('{}', { status: 502 })),
);

roleMatrix({
  label: 'role-matrix-monitors',
  title: 'role and route matrix: endpoint monitors and webhooks',
  cleanup: async (org) => {
    await getDb().delete(endpointMonitors).where(eq(endpointMonitors.orgId, org.orgId));
    await getDb().delete(outboundWebhooks).where(eq(outboundWebhooks.orgId, org.orgId));
  },
  fill: (m) => {
    const monitor = async () =>
      (
        await json<{ monitor: { id: string } }>(
          m.owner.call(
            'POST',
            '/api/endpoint-monitors',
            { spaceId: m.spaceA, name: 'F', url: 'https://example.com/up' },
            fresh(),
          ),
        )
      ).monitor.id;
    const webhook = async () =>
      (
        await json<{ webhook: { id: string } }>(
          m.owner.call(
            'POST',
            '/api/webhooks',
            { spaceId: m.spaceA, name: 'F', url: 'https://example.com/h', events: ['announcement.sent'] },
            fresh(),
          ),
        )
      ).webhook.id;
    const monitorRoute = (method: string, tail: string, needs: 'viewer' | 'admin', body?: unknown) =>
      m.add(`${method} /endpoint-monitors/:id${tail}`, needs, true, async () => ({
        method,
        path: `/api/endpoint-monitors/${await monitor()}${tail}`,
        ...(body !== undefined && { body }),
      }));

    m.add('GET /endpoint-monitors?spaceId', 'admin', true, async () => ({
      method: 'GET',
      path: `/api/endpoint-monitors?spaceId=${m.spaceA}`,
    }));
    monitorRoute('GET', '', 'admin');
    monitorRoute('PATCH', '', 'admin', { name: 'N' });
    monitorRoute('DELETE', '', 'admin');
    monitorRoute('POST', '/pause', 'admin');
    monitorRoute('POST', '/resume', 'admin');
    monitorRoute('GET', '/history', 'admin');
    monitorRoute('GET', '/incidents', 'admin');
    monitorRoute('POST', '/maintenance', 'admin', {
      startsAt: '2030-01-01T00:00:00.000Z',
      endsAt: '2030-01-01T01:00:00.000Z',
    });
    monitorRoute('POST', '/test', 'admin');
    m.add('DELETE /endpoint-monitors/:id/maintenance/:windowId', 'admin', true, async () => {
      const id = await monitor();
      const made = await json<{ window?: { id: string }; maintenanceWindow?: { id: string }; id?: string }>(
        m.owner.call(
          'POST',
          `/api/endpoint-monitors/${id}/maintenance`,
          { startsAt: '2030-01-01T00:00:00.000Z', endsAt: '2030-01-01T01:00:00.000Z' },
          fresh(),
        ),
      );
      const windowId = made.window?.id ?? made.maintenanceWindow?.id ?? made.id ?? '';
      return { method: 'DELETE', path: `/api/endpoint-monitors/${id}/maintenance/${windowId}` };
    });

    m.add('GET /webhooks?spaceId', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/webhooks?spaceId=${m.spaceA}`,
    }));
    m.add('POST /webhooks/:id/test', 'admin', false, async () => ({
      method: 'POST',
      path: `/api/webhooks/${await webhook()}/test`,
    }));
    m.add('GET /webhooks/:id/deliveries', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/webhooks/${await webhook()}/deliveries`,
    }));
  },
});
