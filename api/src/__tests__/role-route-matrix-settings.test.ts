/**
 * The role-by-route matrix for the settings-style routes that hang off a Space or an announcement: monitor rules and
 * partner mappings, ack settings, scheduled reports, routing rules, agent triggers, SLA settings, labels and the
 * webhook resend. Requires a live DATABASE_URL and Redis (the resend queues a job).
 */
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import {
  agentTriggerRules,
  announcements,
  endpointMonitors,
  labels,
  orgEmailDomains,
  outboundWebhookDeliveries,
  outboundWebhooks,
  routingRules,
  scheduledReports,
  slaConfigs,
} from '../db/index.js';
import { createPendingWebhookDelivery } from '../repositories/outbound-webhooks.js';
import { createTestPartner } from './helpers/test-org.js';
import { fresh, json, roleMatrix } from './helpers/role-matrix.js';

roleMatrix({
  label: 'role-matrix-settings',
  title: 'role and route matrix: settings routes',
  cleanup: async (org) => {
    const db = getDb();
    await db.delete(outboundWebhookDeliveries).where(eq(outboundWebhookDeliveries.orgId, org.orgId));
    await db.delete(outboundWebhooks).where(eq(outboundWebhooks.orgId, org.orgId));
    await db.delete(agentTriggerRules).where(eq(agentTriggerRules.orgId, org.orgId));
    await db.delete(scheduledReports).where(eq(scheduledReports.orgId, org.orgId));
    await db.delete(routingRules).where(eq(routingRules.orgId, org.orgId));
    await db.delete(slaConfigs).where(eq(slaConfigs.orgId, org.orgId));
    await db.delete(labels).where(eq(labels.orgId, org.orgId));
    await db.delete(endpointMonitors).where(eq(endpointMonitors.orgId, org.orgId));
    await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
    await db.delete(orgEmailDomains).where(eq(orgEmailDomains.orgId, org.orgId));
  },
  fill: (m) => {
    const need = (id: string | undefined, what: string): string => {
      if (!id) throw new Error(`fixture failed: ${what}`);
      return id;
    };
    const create = async <T>(path: string, body: unknown): Promise<T> =>
      json<T>(m.owner.call('POST', path, body, fresh()));
    const monitor = async () =>
      (
        await create<{ monitor: { id: string } }>('/api/endpoint-monitors', {
          spaceId: m.spaceA,
          name: 'F',
          url: 'https://example.com/up',
        })
      ).monitor.id;
    const ruleBody = {
      name: 'R',
      conditions: [{ field: 'status_code', operator: 'eq', value: '500' }],
      destinations: [{ type: 'email', config: { to: 'a@example.com' } }],
    };
    const rule = async () => {
      const id = await monitor();
      const r = await create<{ rule: { id: string } }>(`/api/monitors/${id}/rules`, ruleBody);
      return { id, ruleId: need(r.rule?.id, 'monitor rule') };
    };
    const draft = async () =>
      (
        await create<{ announcement: { id: string } }>('/api/announcements', {
          spaceId: m.spaceA,
          title: 'F',
          source: 'x',
        })
      ).announcement.id;
    const withAck = async () => {
      const id = await draft();
      await create(`/api/announcements/${id}/ack-config`, { deadlineAt: '2030-01-01T00:00:00.000Z' });
      return id;
    };

    m.add('GET /monitors/:id/rules', 'admin', true, async () => ({
      method: 'GET',
      path: `/api/monitors/${await monitor()}/rules`,
    }));
    m.add('POST /monitors/:id/rules', 'admin', true, async () => ({
      method: 'POST',
      path: `/api/monitors/${await monitor()}/rules`,
      body: ruleBody,
    }));
    m.add('PATCH /monitors/:id/rules/:ruleId', 'admin', true, async () => {
      const r = await rule();
      return { method: 'PATCH', path: `/api/monitors/${r.id}/rules/${r.ruleId}`, body: { name: 'N' } };
    });
    m.add('DELETE /monitors/:id/rules/:ruleId', 'admin', true, async () => {
      const r = await rule();
      return { method: 'DELETE', path: `/api/monitors/${r.id}/rules/${r.ruleId}` };
    });
    m.add('GET /monitors/:id/partner-mappings', 'admin', true, async () => ({
      method: 'GET',
      path: `/api/monitors/${await monitor()}/partner-mappings`,
    }));
    m.add('POST /monitors/:id/partner-mappings', 'admin', true, async () => ({
      method: 'POST',
      path: `/api/monitors/${await monitor()}/partner-mappings`,
      body: { arrayPath: 'a', idField: 'id', fieldValue: 'x', partnerId: await createTestPartner(m.owner) },
    }));

    m.add('GET /announcements/:id/ack-config', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/announcements/${await withAck()}/ack-config`,
    }));
    m.add('POST /announcements/:id/ack-config', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/announcements/${await draft()}/ack-config`,
      body: { deadlineAt: '2030-01-01T00:00:00.000Z' },
    }));
    m.add('DELETE /announcements/:id/ack-config', 'operator', true, async () => ({
      method: 'DELETE',
      path: `/api/announcements/${await withAck()}/ack-config`,
    }));
    m.add('POST /announcements/:id/ack-followup', 'operator', true, async () => ({
      method: 'POST',
      path: `/api/announcements/${await withAck()}/ack-followup`,
    }));
    m.add('GET /announcements/:id/ack-export', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/announcements/${await withAck()}/ack-export`,
    }));

    m.add('GET /scheduled-reports?spaceId', 'admin', true, async () => ({
      method: 'GET',
      path: `/api/scheduled-reports?spaceId=${m.spaceA}`,
    }));
    const report = async () =>
      (
        await create<{ report: { id: string } }>('/api/scheduled-reports', {
          name: 'R',
          frequency: 'weekly',
          recipientEmails: ['a@example.com'],
          spaceId: m.spaceA,
        })
      ).report?.id ?? need(undefined, 'scheduled report');
    m.add('POST /scheduled-reports', 'admin', true, async () => ({
      method: 'POST',
      path: '/api/scheduled-reports',
      body: { name: 'R', frequency: 'weekly', recipientEmails: ['a@example.com'], spaceId: m.spaceA },
    }));
    m.add('PATCH /scheduled-reports/:id', 'admin', true, async () => ({
      method: 'PATCH',
      path: `/api/scheduled-reports/${await report()}`,
      body: { name: 'N' },
    }));
    m.add('DELETE /scheduled-reports/:id', 'admin', true, async () => ({
      method: 'DELETE',
      path: `/api/scheduled-reports/${await report()}`,
    }));

    const routing = async () =>
      (
        await create<{ routingRule: { id: string } }>('/api/routing-rules', {
          name: 'R',
          spaceId: m.spaceA,
          destinations: [{ type: 'webhook', webhookUrl: 'https://example.com/h' }],
        })
      ).routingRule?.id ?? need(undefined, 'routing rule');
    m.add('GET /routing-rules', 'admin', true, async () => ({ method: 'GET', path: '/api/routing-rules' }));
    m.add('POST /routing-rules', 'admin', true, async () => ({
      method: 'POST',
      path: '/api/routing-rules',
      body: { name: 'R', spaceId: m.spaceA, destinations: [{ type: 'webhook', webhookUrl: 'https://example.com/h' }] },
    }));
    m.add('GET /routing-rules/:id', 'admin', true, async () => ({
      method: 'GET',
      path: `/api/routing-rules/${await routing()}`,
    }));
    m.add('PATCH /routing-rules/:id', 'admin', true, async () => ({
      method: 'PATCH',
      path: `/api/routing-rules/${await routing()}`,
      body: { name: 'N' },
    }));
    m.add('DELETE /routing-rules/:id', 'admin', true, async () => ({
      method: 'DELETE',
      path: `/api/routing-rules/${await routing()}`,
    }));

    const trigger = async () =>
      (
        await create<{ trigger: { id: string } }>('/api/agent-triggers', {
          name: 'T',
          source: 'webhook',
          spaceId: m.spaceA,
        })
      ).trigger?.id ?? need(undefined, 'agent trigger');
    m.add('GET /agent-triggers', 'admin', true, async () => ({ method: 'GET', path: '/api/agent-triggers' }));
    m.add('POST /agent-triggers', 'admin', true, async () => ({
      method: 'POST',
      path: '/api/agent-triggers',
      body: { name: 'T', source: 'webhook', spaceId: m.spaceA },
    }));
    m.add('PATCH /agent-triggers/:id', 'admin', true, async () => ({
      method: 'PATCH',
      path: `/api/agent-triggers/${await trigger()}`,
      body: { autoApprove: true },
    }));
    m.add('DELETE /agent-triggers/:id', 'admin', true, async () => ({
      method: 'DELETE',
      path: `/api/agent-triggers/${await trigger()}`,
    }));
    m.add('POST /agent-triggers/:id/test', 'admin', true, async () => ({
      method: 'POST',
      path: `/api/agent-triggers/${await trigger()}/test`,
    }));

    const sla = async () =>
      (
        await create<{ id: string }>('/api/sla/configs', {
          name: 'S',
          responseTimeMinutes: 30,
          spaceId: m.spaceA,
        })
      ).id ?? need(undefined, 'SLA setting');
    m.add('GET /sla/configs', 'admin', true, async () => ({ method: 'GET', path: '/api/sla/configs' }));
    m.add('POST /sla/configs', 'admin', true, async () => ({
      method: 'POST',
      path: '/api/sla/configs',
      body: { name: 'S', responseTimeMinutes: 30, spaceId: m.spaceA },
    }));
    m.add('PATCH /sla/configs/:id', 'admin', true, async () => ({
      method: 'PATCH',
      path: `/api/sla/configs/${await sla()}`,
      body: { name: 'N' },
    }));
    m.add('DELETE /sla/configs/:id', 'admin', true, async () => ({
      method: 'DELETE',
      path: `/api/sla/configs/${await sla()}`,
    }));
    m.add('GET /sla/breaches', 'outsider', true, async () => ({ method: 'GET', path: '/api/sla/breaches' }));

    const label = async () =>
      (await create<{ label: { id: string } }>('/api/labels', { name: `L${Math.random()}` })).label?.id ??
      need(undefined, 'label');
    m.add('POST /labels', 'drafter', true, async () => ({
      method: 'POST',
      path: '/api/labels',
      body: { name: `L${Math.random()}` },
    }));
    m.add('PATCH /labels/:id', 'drafter', true, async () => ({
      method: 'PATCH',
      path: `/api/labels/${await label()}`,
      body: { name: `N${Math.random()}` },
    }));
    m.add('DELETE /labels/:id', 'drafter', true, async () => ({
      method: 'DELETE',
      path: `/api/labels/${await label()}`,
    }));
    m.add('GET /labels', 'outsider', true, async () => ({ method: 'GET', path: '/api/labels' }));

    const replyDomain = async () => {
      const [row] = await getDb()
        .insert(orgEmailDomains)
        .values({
          orgId: m.owner.orgId,
          domain: `rm-${Math.random().toString(36).slice(2, 8)}.test`,
          provider: 'fake',
          replySubdomain: 'replies.rm.test',
          replyProviderDomainId: 'fake-dom-1',
          receivingProvider: 'fake',
        })
        .returning({ id: orgEmailDomains.id });
      return need(row?.id, 'email domain');
    };
    m.add('GET /inbound-email/status', 'admin', true, async () => ({
      method: 'GET',
      path: '/api/inbound-email/status',
    }));
    m.add('GET /inbound-email/domains/:id/reply-domain', 'admin', false, async () => ({
      method: 'GET',
      path: `/api/inbound-email/domains/${await replyDomain()}/reply-domain`,
    }));
    m.add('POST /inbound-email/domains/:id/reply-domain', 'admin', false, async () => ({
      method: 'POST',
      path: `/api/inbound-email/domains/${await replyDomain()}/reply-domain`,
    }));
    m.add('POST /inbound-email/domains/:id/verify', 'admin', false, async () => ({
      method: 'POST',
      path: `/api/inbound-email/domains/${await replyDomain()}/verify`,
    }));

    m.add('POST /webhooks/deliveries/:id/resend', 'admin', true, async () => {
      const hook = await create<{ webhook: { id: string } }>('/api/webhooks', {
        spaceId: m.spaceA,
        name: 'F',
        url: 'https://example.com/h',
        events: ['announcement.sent'],
      });
      const d = await createPendingWebhookDelivery(getDb(), {
        orgId: m.owner.orgId,
        webhookId: hook.webhook.id,
        eventType: 'announcement.sent',
        payload: {},
      });
      return { method: 'POST', path: `/api/webhooks/deliveries/${d?.id}/resend` };
    });
  },
});
