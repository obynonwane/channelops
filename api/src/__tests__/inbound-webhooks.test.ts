import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHmac } from 'crypto';

// Must mock before importing app
const { dispatchReply } = vi.hoisted(() => ({ dispatchReply: vi.fn() }));
vi.mock('../services/reply-dispatcher.js', () => ({ dispatchReply }));

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

import { app } from '../app.js';

const SECRETS = {
  LINEAR_WEBHOOK_SECRET: 'linear-secret',
  JIRA_WEBHOOK_SECRET: 'jira-secret',
  INBOUND_WEBHOOK_SECRET: 'resolve-secret',
};

beforeEach(() => {
  dispatchReply.mockReset();
  dispatchReply.mockResolvedValue(undefined);
  for (const [k, v] of Object.entries(SECRETS)) vi.stubEnv(k, v);
});
afterEach(() => vi.unstubAllEnvs());

/** Posts as the real sender would: Linear and Jira sign the body, the resolve endpoint carries a bearer token. */
async function post(path: string, body: unknown, headers?: Record<string, string>): Promise<Response> {
  const raw = JSON.stringify(body);
  const auth: Record<string, string> = path.endsWith('/linear')
    ? { 'linear-signature': 'sha256=' + createHmac('sha256', SECRETS.LINEAR_WEBHOOK_SECRET).update(raw).digest('hex') }
    : path.endsWith('/jira')
      ? {
          'x-hub-signature-256':
            'sha256=' + createHmac('sha256', SECRETS.JIRA_WEBHOOK_SECRET).update(raw).digest('hex'),
        }
      : { Authorization: `Bearer ${SECRETS.INBOUND_WEBHOOK_SECRET}` };
  return app.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth, ...headers },
      body: raw,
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
        headers: {
          'Content-Type': 'application/json',
          'linear-signature': createHmac('sha256', SECRETS.LINEAR_WEBHOOK_SECRET).update('not-json').digest('hex'),
        },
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
        headers: {
          'Content-Type': 'application/json',
          'x-hub-signature-256': createHmac('sha256', SECRETS.JIRA_WEBHOOK_SECRET).update('{broken json').digest('hex'),
        },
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
    const res = await post(
      '/api/inbound-webhooks/resolve',
      { conversationId: '00000000-0000-0000-0000-000000000000', orgId: '00000000-0000-0000-0000-000000000000' },
      { Authorization: 'Bearer wrong' },
    );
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

describe('when a signing secret is not configured', () => {
  const replyPayload = {
    type: 'Comment',
    action: 'create',
    data: { body: '[customer-reply] hello', labels: [{ name: 'channelops_conversation_id:c-1' }] },
  };

  it('refuses a Linear event instead of accepting it unsigned', async () => {
    vi.stubEnv('LINEAR_WEBHOOK_SECRET', '');
    const res = await app.fetch(
      new Request('http://localhost/api/inbound-webhooks/linear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(replyPayload),
      }),
    );
    expect(res.status).toBe(503);
    expect(dispatchReply).not.toHaveBeenCalled();
  });

  it('refuses a Jira event instead of accepting it unsigned', async () => {
    vi.stubEnv('JIRA_WEBHOOK_SECRET', '');
    const res = await app.fetch(
      new Request('http://localhost/api/inbound-webhooks/jira', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookEvent: 'comment_created',
          comment: { body: '[customer-reply] hello' },
          issue: { fields: { customfield_channelops_conversation_id: 'c-1' } },
        }),
      }),
    );
    expect(res.status).toBe(503);
    expect(dispatchReply).not.toHaveBeenCalled();
  });

  it('refuses to resolve a conversation without a configured bearer token', async () => {
    vi.stubEnv('INBOUND_WEBHOOK_SECRET', '');
    const res = await app.fetch(
      new Request('http://localhost/api/inbound-webhooks/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: '00000000-0000-0000-0000-000000000000',
          orgId: '00000000-0000-0000-0000-000000000000',
        }),
      }),
    );
    expect(res.status).toBe(503);
  });

  it('refuses an unsigned Linear event even when a secret is configured', async () => {
    const res = await app.fetch(
      new Request('http://localhost/api/inbound-webhooks/linear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(replyPayload),
      }),
    );
    expect(res.status).toBe(401);
  });
});
