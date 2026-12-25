import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  configs: [] as Array<{ id: string; spaceId: string; events: string[] }>,
  inserted: [] as Array<{ webhookId: string }>,
  add: vi.fn(),
}));

vi.mock('../queues/index.js', () => ({ webhookDeliveryQueue: { add: h.add } }));
vi.mock('../db/index.js', () => ({
  outboundWebhooks: { orgId: 'org_id', spaceId: 'space_id' },
  outboundWebhookDeliveries: {},
  createDb: () => ({
    select: () => ({ from: () => ({ where: async () => h.configs }) }),
    insert: () => ({
      values: (row: { webhookId: string }) => {
        h.inserted.push(row);
        return { returning: async () => [{ id: `d-${h.inserted.length}` }] };
      },
    }),
  }),
}));

import { emitWebhookEvent } from '../lib/emit-webhook.js';

beforeEach(() => {
  vi.clearAllMocks();
  h.inserted.length = 0;
  h.configs.length = 0;
  vi.stubEnv('DATABASE_URL', 'postgres://x');
});

describe('emitWebhookEvent keeps to one Space', () => {
  it('delivers an event only to the webhooks of its own Space', async () => {
    h.configs.push(
      { id: 'in-a', spaceId: 'space-a', events: [] },
      { id: 'in-b', spaceId: 'space-b', events: [] },
    );
    await emitWebhookEvent({ event: 'announcement.sent', orgId: 'org-1', spaceId: 'space-a', payload: {} });
    expect(h.inserted.map((r) => r.webhookId)).toEqual(['in-a']);
    expect(h.add).toHaveBeenCalledTimes(1);
  });

  it('still honours the events a webhook asked for', async () => {
    h.configs.push(
      { id: 'wants-ack', spaceId: 'space-a', events: ['ack.completed'] },
      { id: 'wants-sent', spaceId: 'space-a', events: ['announcement.sent'] },
    );
    await emitWebhookEvent({ event: 'announcement.sent', orgId: 'org-1', spaceId: 'space-a', payload: {} });
    expect(h.inserted.map((r) => r.webhookId)).toEqual(['wants-sent']);
  });
});
