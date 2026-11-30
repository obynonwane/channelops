import { describe, it, expect, vi } from 'vitest';
import { createHmac } from 'crypto';

// Must mock before importing app
vi.mock('../services/reply-dispatcher.js', () => ({
  dispatchReply: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { app } from '../app.js';

async function post(path: string, body: unknown, headers?: Record<string, string>): Promise<Response> {
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    }),
  );
}

describe('POST /api/inbound-webhooks/linear', () => {
  it('returns ok for non-Comment events', async () => {
    const res = await post('/api/inbound-webhooks/linear', {
      type: 'Issue',
      action: 'create',
      data: {},
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns ok for Comment without [customer-reply] tag', async () => {
    const res = await post('/api/inbound-webhooks/linear', {
      type: 'Comment',
      action: 'create',
      data: { body: 'regular internal comment', labels: [] },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns ok for Comment with [customer-reply] but no conversation label', async () => {
    const res = await post('/api/inbound-webhooks/linear', {
      type: 'Comment',
      action: 'create',
      data: {
        body: '[customer-reply] Please check this',
        labels: [{ name: 'bug' }, { name: 'priority:high' }],
      },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns 400 for invalid JSON', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/inbound-webhooks/linear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'not-json',
      }),
    );
    expect(res.status).toBe(400);
  });

  it('rejects with 401 when LINEAR_WEBHOOK_SECRET is set and signature is invalid', async () => {
    vi.stubEnv('LINEAR_WEBHOOK_SECRET', 'test-linear-secret');
    const payload = JSON.stringify({ type: 'Comment', action: 'create', data: {} });
    const res = await app.fetch(
      new Request('http://localhost/api/inbound-webhooks/linear', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'linear-signature': 'sha256=invalidsignature',
        },
        body: payload,
      }),
    );
    expect(res.status).toBe(401);
    vi.unstubAllEnvs();
  });

  it('accepts valid HMAC signature when LINEAR_WEBHOOK_SECRET is set', async () => {
    const secret = 'test-linear-secret';
    vi.stubEnv('LINEAR_WEBHOOK_SECRET', secret);
    const payload = JSON.stringify({ type: 'Issue', action: 'create', data: {} });
    const sig = 'sha256=' + createHmac('sha256', secret).update(payload).digest('hex');
    const res = await app.fetch(
      new Request('http://localhost/api/inbound-webhooks/linear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'linear-signature': sig },
        body: payload,
      }),
    );
    expect(res.status).toBe(200);
    vi.unstubAllEnvs();
  });
});

describe('POST /api/inbound-webhooks/jira', () => {
  it('returns ok for unrecognised webhook event', async () => {
    const res = await post('/api/inbound-webhooks/jira', {
      webhookEvent: 'issue_created',
      issue: {},
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns ok for comment_created without [customer-reply]', async () => {
    const res = await post('/api/inbound-webhooks/jira', {
      webhookEvent: 'comment_created',
      comment: { body: 'just an internal note', id: '123' },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns ok for comment_created with [customer-reply] but no conversation field', async () => {
    const res = await post('/api/inbound-webhooks/jira', {
      webhookEvent: 'comment_created',
      comment: { body: '[customer-reply] Response from agent', id: '456' },
      issue: { fields: {} },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it('returns 400 for invalid JSON', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/inbound-webhooks/jira', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{broken json',
      }),
    );
    expect(res.status).toBe(400);
  });
});

describe('POST /api/inbound-webhooks/resolve', () => {
  it('returns 400 when conversationId and orgId are missing', async () => {
    const res = await post('/api/inbound-webhooks/resolve', {});
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('required');
  });

  it('returns 400 when only conversationId is provided', async () => {
    const res = await post('/api/inbound-webhooks/resolve', {
      conversationId: '00000000-0000-0000-0000-000000000000',
    });
    expect(res.status).toBe(400);
  });

  it('returns 404 when conversation does not exist', async () => {
    const res = await post('/api/inbound-webhooks/resolve', {
      conversationId: '00000000-0000-0000-0000-000000000000',
      orgId: '00000000-0000-0000-0000-000000000000',
    });
    expect(res.status).toBe(404);
  });

  it('returns 401 when INBOUND_WEBHOOK_SECRET is set and Bearer is wrong', async () => {
    vi.stubEnv('INBOUND_WEBHOOK_SECRET', 'my-secret-123');
    const res = await post('/api/inbound-webhooks/resolve', {
      conversationId: '00000000-0000-0000-0000-000000000000',
      orgId: '00000000-0000-0000-0000-000000000000',
    });
    expect(res.status).toBe(401);
    vi.unstubAllEnvs();
  });

  it('passes auth check when Bearer matches INBOUND_WEBHOOK_SECRET', async () => {
    const secret = 'correct-secret-456';
    vi.stubEnv('INBOUND_WEBHOOK_SECRET', secret);
    const res = await app.fetch(
      new Request('http://localhost/api/inbound-webhooks/resolve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({
          conversationId: '00000000-0000-0000-0000-000000000000',
          orgId: '00000000-0000-0000-0000-000000000000',
        }),
      }),
    );
    // 404 means auth passed (conversation just doesn't exist)
    expect(res.status).toBe(404);
    vi.unstubAllEnvs();
  });
});
