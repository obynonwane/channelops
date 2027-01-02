/**
 * The role-by-route matrix for the official WhatsApp route: connecting, adding the account details and changing
 * templates are org-level and need `admin` (Org Owner or Org Admin). Listing templates is open to every member.
 * A route whose success path would call Meta is checked for refusal only. Requires a live DATABASE_URL.
 */
import { vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { platformConnections, whatsappTemplates } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';
import { roleMatrix } from './helpers/role-matrix.js';

vi.stubGlobal(
  'fetch',
  ((real: typeof fetch) => (input: string | URL | Request, init?: RequestInit) =>
    String(input).includes('graph.facebook.com')
      ? Promise.resolve(new Response(JSON.stringify({ success: true }), { status: 200 }))
      : real(input, init))(globalThis.fetch),
);

roleMatrix({
  label: 'role-matrix-wac',
  title: 'role and route matrix: official WhatsApp route',
  cleanup: async (org) => {
    const db = getDb();
    await db.delete(whatsappTemplates).where(eq(whatsappTemplates.orgId, org.orgId));
    await db.delete(platformConnections).where(eq(platformConnections.orgId, org.orgId));
  },
  fill: (m) => {
    const connection = async () => {
      const [c] = await getDb()
        .insert(platformConnections)
        .values({
          orgId: m.owner.orgId,
          platform: 'whatsapp',
          name: 'Matrix',
          status: 'active',
          meta: { phoneNumberId: 'P1', wabaId: '123456789', token: encryptSecret('tok') },
        })
        .returning({ id: platformConnections.id });
      return c!.id;
    };
    const template = async () => {
      const connectionId = await connection();
      const [t] = await getDb()
        .insert(whatsappTemplates)
        .values({ orgId: m.owner.orgId, connectionId, templateName: 'a', bodyText: 'b' })
        .returning({ id: whatsappTemplates.id });
      return { connectionId, id: t!.id };
    };

    m.add('POST connectors/whatsapp/connect', 'admin', false, async () => ({
      method: 'POST',
      path: '/api/connectors/whatsapp/connect',
      body: {
        phoneNumberId: 'P1',
        accessToken: 'tok',
        phoneNumber: '+4477',
        wabaId: '123456789',
        env: 'test',
        audiences: ['Matrix'],
        spaceId: m.spaceA,
      },
    }));
    m.add('PATCH connectors/whatsapp/connections/:id', 'admin', true, async () => ({
      method: 'PATCH',
      path: `/api/connectors/whatsapp/connections/${await connection()}`,
      body: { appSecret: 'a-long-app-secret' },
    }));
    m.add('GET whatsapp/:id/templates', 'outsider', true, async () => ({
      method: 'GET',
      path: `/api/whatsapp/${await connection()}/templates`,
    }));
    m.add('POST whatsapp/:id/templates', 'admin', false, async () => ({
      method: 'POST',
      path: `/api/whatsapp/${await connection()}/templates`,
      body: { name: 'matrix_one', bodyText: 'Hello' },
    }));
    m.add('POST whatsapp/:id/templates/notice', 'admin', false, async () => ({
      method: 'POST',
      path: `/api/whatsapp/${await connection()}/templates/notice`,
    }));
    m.add('POST whatsapp/:id/templates/sync', 'admin', false, async () => ({
      method: 'POST',
      path: `/api/whatsapp/${await connection()}/templates/sync`,
    }));
    m.add('DELETE whatsapp/:id/templates/:templateId', 'admin', true, async () => {
      const t = await template();
      return { method: 'DELETE', path: `/api/whatsapp/${t.connectionId}/templates/${t.id}` };
    });
  },
});
