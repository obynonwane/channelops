import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOPIC, signingKey, snsBody, notificationFor } from './helpers/sns-signing.js';

const findFirst = vi.fn();
const findMany = vi.fn();
const inserts: { table: unknown; values: unknown }[] = [];

function insertChain(table: unknown) {
  return {
    values: (values: unknown) => {
      inserts.push({ table, values });
      return Object.assign(Promise.resolve(), {
        onConflictDoNothing: () =>
          Object.assign(Promise.resolve(), { returning: () => Promise.resolve([{ id: 'row-1' }]) }),
      });
    },
  };
}

vi.mock('../database.js', () => {
  const db: Record<string, unknown> = {
    query: { channels: { findFirst, findMany } },
    insert: (table: unknown) => insertChain(table),
    transaction: (fn: (tx: unknown) => unknown) => fn(db),
  };
  return { getDb: () => db };
});

const { emailWebhookRoute } = await import('../routes/email-webhook.js');
const { emailBounces, blockList } = await import('../db/index.js');

const fetched: string[] = [];
const awsFetch = vi.fn(async (url: string | URL | Request) => {
  fetched.push(String(url));
  return new Response(String(url).includes('SimpleNotificationService') ? signingKey().certificate : 'ok', {
    status: 200,
  });
});

const post = (body: string) => emailWebhookRoute.request('/email/ses', { method: 'POST', body });
const bounceNotice = (address = 'partner@example.com') =>
  notificationFor({
    eventType: 'Bounce',
    bounce: {
      bounceType: 'Permanent',
      feedbackId: 'fb-9',
      bouncedRecipients: [{ emailAddress: address, status: '5.1.1' }],
    },
  });

beforeEach(() => {
  vi.stubEnv('SES_SNS_TOPIC_ARNS', TOPIC);
  vi.stubGlobal('fetch', awsFetch);
  findFirst.mockReset().mockResolvedValue({ id: 'ch-1', orgId: 'org-1' });
  findMany.mockReset().mockResolvedValue([{ id: 'ch-1', orgId: 'org-1' }]);
  inserts.length = 0;
  fetched.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('POST /webhooks/email/ses', () => {
  it('keeps the domain the message was sent from', async () => {
    const body = notificationFor({
      eventType: 'Bounce',
      mail: { source: 'News <news@Mail.Example.com>' },
      bounce: {
        bounceType: 'Permanent',
        feedbackId: 'fb-11',
        bouncedRecipients: [{ emailAddress: 'partner@example.com' }],
      },
    });
    expect((await post(body)).status).toBe(200);
    expect(inserts[0]).toMatchObject({
      table: emailBounces,
      values: { fromDomain: 'mail.example.com', eventId: 'fb-11:partner@example.com' },
    });
  });

  it('records a hard bounce and blocks the address when one organisation owns it', async () => {
    expect((await post(bounceNotice())).status).toBe(200);
    expect(inserts[0]).toMatchObject({
      table: emailBounces,
      values: { orgId: 'org-1', bounceType: 'hard', bounceCode: '5.1.1' },
    });
    expect(inserts[1]).toMatchObject({ table: blockList, values: { reason: 'bounce' } });
  });

  it('records nothing when two organisations own the address', async () => {
    findMany.mockResolvedValue([
      { id: 'ch-1', orgId: 'org-1' },
      { id: 'ch-2', orgId: 'org-2' },
    ]);
    expect((await post(bounceNotice())).status).toBe(200);
    expect(inserts).toHaveLength(0);
  });

  it('blocks an address that complained', async () => {
    const body = notificationFor({
      eventType: 'Complaint',
      complaint: { feedbackId: 'fb-10', complainedRecipients: [{ emailAddress: 'partner@example.com' }] },
    });
    expect((await post(body)).status).toBe(200);
    expect(inserts).toHaveLength(2);
    expect(inserts[0]).toMatchObject({ table: emailBounces, values: { bounceType: 'complaint' } });
    expect(inserts[1]).toMatchObject({ table: blockList, values: { reason: 'complaint' } });
  });

  it('confirms a subscription to one of our topics', async () => {
    const body = snsBody('SubscriptionConfirmation', {
      Message: 'confirm',
      SubscribeURL: 'https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription&Token=t',
      Token: 't',
    });
    expect((await post(body)).status).toBe(200);
    expect(fetched).toContain('https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription&Token=t');
    expect(inserts).toHaveLength(0);
  });

  it('answers 401 and records nothing for a message with a bad signature', async () => {
    const tampered = JSON.stringify({
      ...JSON.parse(bounceNotice()),
      Message: JSON.stringify({ eventType: 'Bounce' }),
    });
    expect((await post(tampered)).status).toBe(401);
    expect(inserts).toHaveLength(0);
  });

  it('answers 401 for a topic that is not on the list', async () => {
    const body = notificationFor({ eventType: 'Delivery' }, { TopicArn: 'arn:aws:sns:us-east-1:999999999999:evil' });
    expect((await post(body)).status).toBe(401);
  });

  it('answers 503 while no topic is set', async () => {
    vi.stubEnv('SES_SNS_TOPIC_ARNS', '');
    expect((await post(bounceNotice())).status).toBe(503);
  });

  it('answers 400 for a body that is not an SNS message', async () => {
    expect((await post('{"hello":1}')).status).toBe(400);
  });
});
