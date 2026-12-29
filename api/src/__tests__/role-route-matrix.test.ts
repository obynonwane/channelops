/**
 * The role-by-route matrix of the DEV-129 spec: each Space-scoped write route is called by a person with no
 * membership in the Space, a Viewer, a Drafter, an Operator and the Space Admin. Callers below `needs` must be
 * refused (403 or 404); callers at or above it must get past the check (`allowed` is skipped where the probe cannot
 * reach the success path). Requires a live DATABASE_URL.
 */
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  announcementTemplates,
  announcements,
  endpointMonitors,
  outboundWebhooks,
  campaigns,
  reminderConfigs,
} from '../db/index.js';
import { createTestPartner } from './helpers/test-org.js';
import { fresh, json, roleMatrix } from './helpers/role-matrix.js';

roleMatrix({
  label: 'role-matrix',
  title: 'role and route matrix',
  cleanup: async (org) => {
    const db = getDb();
    await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
    await db.delete(campaigns).where(eq(campaigns.orgId, org.orgId));
    await db.delete(reminderConfigs).where(eq(reminderConfigs.orgId, org.orgId));
    await db.delete(announcementTemplates).where(eq(announcementTemplates.orgId, org.orgId));
    await db.delete(outboundWebhooks).where(eq(outboundWebhooks.orgId, org.orgId));
    await db.delete(endpointMonitors).where(eq(endpointMonitors.orgId, org.orgId));
  },
  fill: (m) => {
    async function draftId(): Promise<string> {
      const r = await json<{ announcement: { id: string } }>(
        m.owner.call('POST', '/api/announcements', { spaceId: m.spaceA, title: 'Fixture', source: 'Hello' }, fresh()),
      );
      if (!r.announcement) throw new Error(JSON.stringify(r));
      return r.announcement.id;
    }

    m.add('POST /announcements', 'drafter', true, async () => ({
      method: 'POST',
      path: '/api/announcements',
      body: { spaceId: m.spaceA, title: 'P', source: 'x' },
    }));
    m.add('PATCH /announcements/:id', 'drafter', true, async () => ({
      method: 'PATCH',
      path: `/api/announcements/${await draftId()}`,
      body: { title: 'P2' },
    }));
    m.add('DELETE /announcements/:id', 'drafter', true, async () => ({
      method: 'DELETE',
      path: `/api/announcements/${await draftId()}`,
    }));
    m.add('POST /announcements/:id/format', 'drafter', true, async () => ({
      method: 'POST',
      path: `/api/announcements/${await draftId()}/format`,
    }));
    m.add('POST /announcements/:id/improve', 'drafter', false, async () => ({
      method: 'POST',
      path: `/api/announcements/${await draftId()}/improve`,
    }));
    m.add('PUT /announcements/:id/variants/slack', 'drafter', false, async () => ({
      method: 'PUT',
      path: `/api/announcements/${await draftId()}/variants/slack`,
      body: { text: 'x' },
    }));
    m.add('POST /announcements/:id/versions', 'drafter', true, async () => ({
      method: 'POST',
      path: `/api/announcements/${await draftId()}/versions`,
      body: { label: 'v' },
    }));
    m.add('POST /announcements/:id/test', 'operator', false, async () => ({
      method: 'POST',
      path: `/api/announcements/${await draftId()}/test`,
    }));
    m.add('POST /announcements/:id/submit', 'operator', false, async () => ({
      method: 'POST',
      path: `/api/announcements/${await draftId()}/submit`,
      body: {},
    }));
    m.add('POST /announcements/:id/approve', 'operator', false, async () => ({
      method: 'POST',
      path: `/api/announcements/${await draftId()}/approve`,
    }));
    m.add('POST /announcements/:id/reject', 'operator', false, async () => ({
      method: 'POST',
      path: `/api/announcements/${await draftId()}/reject`,
      body: { reason: 'no' },
    }));
    m.add('POST /announcements/:id/cancel', 'operator', false, async () => ({
      method: 'POST',
      path: `/api/announcements/${await draftId()}/cancel`,
    }));
    m.add('POST /announcements/:id/correct', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/announcements/${await draftId()}/correct`,
      body: { correctedSource: 'x' },
    }));
    m.add('POST /announcements/:id/acks/remind', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/announcements/${await draftId()}/acks/remind`,
    }));
    m.add('POST /announcements/:id/retry-sms-failed', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/announcements/${await draftId()}/retry-sms-failed`,
    }));
    m.add('POST /campaigns', 'operator', true, async () => ({
      method: 'POST',
      path: '/api/campaigns',
      body: { spaceId: m.spaceA, name: 'C' },
    }));
    const campaign = async () =>
      (
        await json<{ campaign: { id: string } }>(
          m.owner.call('POST', '/api/campaigns', { spaceId: m.spaceA, name: 'F' }, fresh()),
        )
      ).campaign.id;
    m.add('PUT /campaigns/:id', 'operator', true, async () => ({
      method: 'PUT',
      path: `/api/campaigns/${await campaign()}`,
      body: { name: 'N' },
    }));
    m.add('DELETE /campaigns/:id', 'operator', true, async () => ({
      method: 'DELETE',
      path: `/api/campaigns/${await campaign()}`,
    }));
    m.add('POST /reminders', 'operator', false, async () => ({
      method: 'POST',
      path: '/api/reminders',
      body: { spaceId: m.spaceA, title: 'R', message: 'm' },
    }));
    const reminder = async (status: 'active' | 'paused' = 'active') => {
      const [row] = await getDb()
        .insert(reminderConfigs)
        .values({
          orgId: m.owner.orgId,
          spaceId: m.spaceA,
          title: 'F',
          message: 'm',
          status,
          createdBy: m.owner.userId,
        })
        .returning({ id: reminderConfigs.id });
      return row?.id ?? '';
    };
    m.add('PATCH /reminders/:id', 'operator', true, async () => ({
      method: 'PATCH',
      path: `/api/reminders/${await reminder('paused')}`,
      body: { title: 'N' },
    }));
    m.add('POST /reminders/:id/pause', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/reminders/${await reminder()}/pause`,
    }));
    m.add('POST /audiences', 'operator', true, async () => ({
      method: 'POST',
      path: '/api/audiences',
      body: { spaceId: m.spaceA, name: `A${Math.random()}` },
    }));
    const audience = async () =>
      (
        await json<{ audience: { id: string } }>(
          m.owner.call('POST', '/api/audiences', { spaceId: m.spaceA, name: `F${Math.random()}` }),
        )
      ).audience.id;
    m.add('PATCH /audiences/:id', 'operator', true, async () => ({
      method: 'PATCH',
      path: `/api/audiences/${await audience()}`,
      body: { name: `N${Math.random()}` },
    }));
    m.add('DELETE /audiences/:id', 'operator', true, async () => ({
      method: 'DELETE',
      path: `/api/audiences/${await audience()}`,
    }));
    m.add('POST /announcement-templates', 'drafter', true, async () => ({
      method: 'POST',
      path: '/api/announcement-templates',
      body: { spaceId: m.spaceA, name: 'T', title: 'T', source: 'x' },
    }));
    const template = async () =>
      (
        await json<{ template: { id: string } }>(
          m.owner.call(
            'POST',
            '/api/announcement-templates',
            { spaceId: m.spaceA, name: 'F', title: 'T', source: 'x' },
            fresh(),
          ),
        )
      ).template.id;
    m.add('PATCH /announcement-templates/:id', 'drafter', true, async () => ({
      method: 'PATCH',
      path: `/api/announcement-templates/${await template()}`,
      body: { name: 'N' },
    }));
    m.add('DELETE /announcement-templates/:id', 'admin', true, async () => ({
      method: 'DELETE',
      path: `/api/announcement-templates/${await template()}`,
    }));
    m.add('POST /webhooks', 'admin', true, async () => ({
      method: 'POST',
      path: '/api/webhooks',
      body: { spaceId: m.spaceA, name: 'W', url: 'https://example.com/h', events: ['announcement.sent'] },
    }));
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
    m.add('DELETE /webhooks/:id', 'admin', true, async () => ({
      method: 'DELETE',
      path: `/api/webhooks/${await webhook()}`,
    }));
    m.add('POST /endpoint-monitors', 'admin', true, async () => ({
      method: 'POST',
      path: '/api/endpoint-monitors',
      body: { spaceId: m.spaceA, name: 'M', url: 'https://example.com/up' },
    }));
    m.add('POST /partners', 'operator', true, async () => ({
      method: 'POST',
      path: '/api/partners',
      body: { spaceId: m.spaceA, name: 'P' },
    }));
    m.add('PATCH /partners/:id', 'operator', true, async () => ({
      method: 'PATCH',
      path: `/api/partners/${await createTestPartner(m.owner)}`,
      body: { name: 'N' },
    }));
    m.add('DELETE /partners/:id', 'operator', true, async () => ({
      method: 'DELETE',
      path: `/api/partners/${await createTestPartner(m.owner)}`,
    }));
    m.add('POST /partners/:id/remove', 'operator', false, async () => ({
      method: 'POST',
      path: `/api/partners/${await createTestPartner(m.owner)}/remove`,
      body: {},
    }));
    m.add('POST /partners/:id/portal-token/regenerate', 'operator', false, async () => ({
      method: 'POST',
      path: `/api/partners/${await createTestPartner(m.owner)}/portal-token/regenerate`,
    }));
    m.add('POST /partners/:id/verify-contact', 'operator', false, async () => ({
      method: 'POST',
      path: `/api/partners/${await createTestPartner(m.owner)}/verify-contact`,
    }));
    m.add('POST /announcements/:id/versions/1/restore', 'drafter', true, async () => {
      const id = await draftId();
      await m.owner.call('POST', `/api/announcements/${id}/versions`, {}, fresh());
      return { method: 'POST', path: `/api/announcements/${id}/versions/1/restore` };
    });
    m.add('GET /announcements/:id/fields', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/announcements/${await draftId()}/fields`,
    }));
    m.add('GET /announcements/:id/versions', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/announcements/${await draftId()}/versions`,
    }));
    m.add('GET /partners/:id', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/partners/${await createTestPartner(m.owner)}`,
    }));
    m.add('GET /partners/:id/portal-token', 'operator', true, async () => ({
      method: 'GET',
      path: `/api/partners/${await createTestPartner(m.owner)}/portal-token`,
    }));

    m.add('GET /partners?spaceId', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/partners?spaceId=${m.spaceA}`,
    }));
    m.add('PUT /partners/:id/custom-fields/:def', 'operator', false, async () => ({
      method: 'PUT',
      path: `/api/personalization/partners/${await createTestPartner(m.owner)}/custom-fields/${crypto.randomUUID()}`,
      body: { value: 'x' },
    }));
    m.add('POST /partners/:id/designated-contacts', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/personalization/partners/${await createTestPartner(m.owner)}/designated-contacts`,
      body: { name: 'Contact' },
    }));
    m.add('POST /spaces/:id/field-definitions', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/personalization/spaces/${m.spaceA}/field-definitions`,
      body: { slug: `f_${Math.random().toString(36).slice(2, 8)}`, label: 'F' },
    }));
    m.add('POST /spaces/:id/segments', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/personalization/spaces/${m.spaceA}/segments`,
      body: { name: `S${Math.random()}`, rules: [] },
    }));
    m.add('POST /import/:spaceId/email-contacts', 'operator', false, async () => ({
      method: 'POST',
      path: `/api/import/${m.spaceA}/email-contacts`,
      body: { contacts: [{ email: `c${Math.random().toString(36).slice(2, 8)}@example.com` }], consentConfirmed: true },
    }));
  },
});
