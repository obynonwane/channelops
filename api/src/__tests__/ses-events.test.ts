import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSesProvider } from '../services/email-providers/ses.js';
import {
  InvalidPayloadError,
  InvalidSignatureError,
  NotConfiguredError,
} from '../services/email-providers/provider.js';
import { CERT_URL, TOPIC, certificateFetch, notificationFor, signingKey, snsBody } from './helpers/sns-signing.js';

const SUBSCRIBE = 'https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription&Token=abc';

const bounce = (type: string, recipients: object[], feedbackId = 'fb-1') => ({
  eventType: 'Bounce',
  bounce: { bounceType: type, feedbackId, bouncedRecipients: recipients },
});

function events(fetchCalls: string[] = []) {
  const provider = createSesProvider({ fetch: certificateFetch(fetchCalls) });
  return (rawBody: string) => provider.events!.parse({ rawBody, headers: {} });
}

beforeEach(() => vi.stubEnv('SES_SNS_TOPIC_ARNS', `arn:aws:sns:us-east-1:111122223333:other, ${TOPIC}`));
afterEach(() => vi.unstubAllEnvs());

describe('ses events: what a notice becomes', () => {
  it('turns a permanent bounce into a hard bounce with its status code', async () => {
    const parse = events();
    const out = await parse(
      notificationFor(bounce('Permanent', [{ emailAddress: 'ada@example.com', status: '5.1.1' }])),
    );
    expect(out).toEqual([
      { type: 'bounced', eventId: 'fb-1:ada@example.com', address: 'ada@example.com', hard: true, code: '5.1.1' },
    ]);
  });

  it.each(['Transient', 'Undetermined'])('turns a %s bounce into a soft bounce', async (kind) => {
    const out = await events()(notificationFor(bounce(kind, [{ emailAddress: 'ada@example.com' }])));
    expect(out).toEqual([expect.objectContaining({ type: 'bounced', hard: false })]);
  });

  it('gives one event for each recipient, with its own id', async () => {
    const out = await events()(
      notificationFor(bounce('Permanent', [{ emailAddress: 'a@example.com' }, { emailAddress: 'B@Example.com' }])),
    );
    expect(out.map((e) => e.address)).toEqual(['a@example.com', 'b@example.com']);
    expect(new Set(out.map((e) => e.eventId)).size).toBe(2);
  });

  it('turns a complaint into one complaint for each person who complained', async () => {
    const out = await events()(
      notificationFor({
        eventType: 'Complaint',
        complaint: {
          feedbackId: 'fb-2',
          complainedRecipients: [{ emailAddress: 'a@example.com' }, { emailAddress: 'b@example.com' }],
        },
      }),
    );
    expect(out).toEqual([
      { type: 'complained', eventId: 'fb-2:a@example.com', address: 'a@example.com' },
      { type: 'complained', eventId: 'fb-2:b@example.com', address: 'b@example.com' },
    ]);
  });

  it('reads a notice written in the older style', async () => {
    const out = await events()(
      notificationFor({
        notificationType: 'Bounce',
        bounce: { bounceType: 'Permanent', bouncedRecipients: [{ emailAddress: 'a@example.com' }] },
      }),
    );
    expect(out).toEqual([expect.objectContaining({ type: 'bounced', hard: true, eventId: 'sns-msg-1:a@example.com' })]);
  });

  it('hands over a bare lower-case address when SES sends a name', async () => {
    const out = await events()(notificationFor(bounce('Permanent', [{ emailAddress: 'Ada <Ada@Example.com>' }])));
    expect(out[0]).toMatchObject({ address: 'ada@example.com' });
  });

  it.each([{ eventType: 'Delivery' }, { eventType: 'Bounce' }, 7])('ignores %j', async (message) => {
    expect(await events()(notificationFor(message))).toEqual([]);
  });

  it('ignores a message that is not JSON', async () => {
    expect(await events()(snsBody('Notification', { Message: 'not json at all' }))).toEqual([]);
  });

  it('accepts a message signed the older way (SHA-1)', async () => {
    const body = notificationFor(bounce('Permanent', [{ emailAddress: 'a@example.com' }]), {}, { version: '1' });
    expect(await events()(body)).toHaveLength(1);
  });

  it('includes the subject in what was signed when there is one', async () => {
    const body = notificationFor(bounce('Permanent', [{ emailAddress: 'a@example.com' }]), {
      Subject: 'Amazon SES Email Event Notification',
    });
    expect(await events()(body)).toHaveLength(1);
  });
});

describe('ses events: who may send them', () => {
  const good = () => notificationFor(bounce('Permanent', [{ emailAddress: 'a@example.com' }]));

  it('refuses a message whose text was changed after it was signed', async () => {
    const tampered = JSON.stringify({
      ...JSON.parse(good()),
      Message: JSON.stringify(bounce('Permanent', [{ emailAddress: 'victim@example.com' }])),
    });
    await expect(events()(tampered)).rejects.toBeInstanceOf(InvalidSignatureError);
  });

  it('refuses a message signed with some other key', async () => {
    const body = notificationFor(
      bounce('Permanent', [{ emailAddress: 'a@example.com' }]),
      {},
      { key: signingKey('other') },
    );
    await expect(events()(body)).rejects.toBeInstanceOf(InvalidSignatureError);
  });

  it('refuses a message from a topic that is not on the list, without fetching anything', async () => {
    const calls: string[] = [];
    const body = notificationFor(bounce('Permanent', [{ emailAddress: 'a@example.com' }]), {
      TopicArn: 'arn:aws:sns:us-east-1:999999999999:evil',
    });
    await expect(events(calls)(body)).rejects.toBeInstanceOf(InvalidSignatureError);
    expect(calls).toEqual([]);
  });

  it.each([
    'https://evil.example/SimpleNotificationService-1.pem',
    'http://sns.us-east-1.amazonaws.com/SimpleNotificationService-1.pem',
    'https://sns.us-east-1.amazonaws.com.evil.example/SimpleNotificationService-1.pem',
    'https://sns.us-east-1.amazonaws.com/other.pem',
  ])('refuses a certificate address that is not an Amazon SNS one (%s), without fetching it', async (certUrl) => {
    const calls: string[] = [];
    const body = notificationFor(bounce('Permanent', [{ emailAddress: 'a@example.com' }]), {}, { certUrl });
    await expect(events(calls)(body)).rejects.toBeInstanceOf(InvalidSignatureError);
    expect(calls).toEqual([]);
  });

  it('refuses a message whose signing certificate has expired', async () => {
    const certUrl = CERT_URL.replace('0123456789abcdef', 'expired000000001');
    const body = notificationFor(bounce('Permanent', [{ emailAddress: 'a@example.com' }]), {}, { certUrl });
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 10 * 24 * 60 * 60 * 1000 });
    try {
      await expect(events()(body)).rejects.toBeInstanceOf(InvalidSignatureError);
    } finally {
      vi.useRealTimers();
    }
  });

  it('answers not set up while no topic is listed', async () => {
    vi.stubEnv('SES_SNS_TOPIC_ARNS', '');
    await expect(events()(good())).rejects.toBeInstanceOf(NotConfiguredError);
  });

  it.each(['not json', '{}', '[]', 'null', JSON.stringify({ Type: 'Notification' })])(
    'answers invalid for %s',
    async (body) => {
      await expect(events()(body)).rejects.toBeInstanceOf(InvalidPayloadError);
    },
  );

  it('fetches the certificate once for many messages', async () => {
    const calls: string[] = [];
    const parse = events(calls);
    const certUrl = CERT_URL.replace('0123456789abcdef', 'cache00000000001');
    const bounceFor = (address: string, id: string) =>
      notificationFor(bounce('Permanent', [{ emailAddress: address }]), { MessageId: id }, { certUrl });
    await parse(bounceFor('a@example.com', 'm1'));
    await parse(bounceFor('b@example.com', 'm2'));
    expect(calls.filter((c) => c === certUrl)).toHaveLength(1);
  });

  it('fails, so SNS tries again, when the certificate cannot be fetched', async () => {
    const provider = createSesProvider({ fetch: (async () => new Response('', { status: 500 })) as typeof fetch });
    const body = notificationFor(
      bounce('Permanent', [{ emailAddress: 'a@example.com' }]),
      {},
      { certUrl: CERT_URL.replace('0123456789abcdef', 'fedcba9876543210') },
    );
    await expect(provider.events!.parse({ rawBody: body, headers: {} })).rejects.toThrow(/could not be fetched/);
  });
});

describe('ses events: confirming a subscription', () => {
  const confirmation = (over: Record<string, string> = {}) =>
    snsBody('SubscriptionConfirmation', {
      Message: 'You have chosen to subscribe',
      SubscribeURL: SUBSCRIBE,
      Token: 'abc',
      ...over,
    });

  it('opens the confirmation address for a topic on the list and returns no events', async () => {
    const calls: string[] = [];
    expect(await events(calls)(confirmation())).toEqual([]);
    expect(calls).toContain(SUBSCRIBE);
  });

  it('refuses a confirmation address that is not an Amazon SNS one, without opening it', async () => {
    const calls: string[] = [];
    await expect(events(calls)(confirmation({ SubscribeURL: 'https://evil.example/confirm' }))).rejects.toBeInstanceOf(
      InvalidSignatureError,
    );
    expect(calls).not.toContain('https://evil.example/confirm');
  });

  it('does not confirm a topic that is not on the list', async () => {
    const calls: string[] = [];
    await expect(
      events(calls)(confirmation({ TopicArn: 'arn:aws:sns:us-east-1:999999999999:evil' })),
    ).rejects.toBeInstanceOf(InvalidSignatureError);
    expect(calls).toEqual([]);
  });

  it('fails when SNS does not accept the confirmation, so it asks again', async () => {
    const provider = createSesProvider({
      fetch: (async (url: string | URL | Request) =>
        new Response(String(url).includes('SimpleNotificationService') ? signingKey().certificate : '', {
          status: String(url).includes('SimpleNotificationService') ? 200 : 403,
        })) as typeof fetch,
    });
    await expect(provider.events!.parse({ rawBody: confirmation(), headers: {} })).rejects.toThrow(
      /could not be confirmed/,
    );
  });
});
