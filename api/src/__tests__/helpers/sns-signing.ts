import { execFileSync } from 'node:child_process';
import { createSign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const TOPIC = 'arn:aws:sns:us-east-1:111122223333:channelops-ses-events';
export const CERT_URL = 'https://sns.us-east-1.amazonaws.com/SimpleNotificationService-0123456789abcdef.pem';

type Key = { certificate: string; privateKey: string };
const made = new Map<string, Key>();

/** A throwaway signing key and certificate, made once for a test run with the openssl on the machine. */
export function signingKey(label = 'default'): Key {
  const known = made.get(label);
  if (known) return known;
  const dir = mkdtempSync(join(tmpdir(), 'sns-'));
  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-keyout',
        join(dir, 'k.pem'),
        '-out',
        join(dir, 'c.pem'),
        '-subj',
        '/CN=sns.test',
        '-days',
        '2',
      ],
      { stdio: 'ignore' },
    );
    const key = {
      certificate: readFileSync(join(dir, 'c.pem'), 'utf8'),
      privateKey: readFileSync(join(dir, 'k.pem'), 'utf8'),
    };
    made.set(label, key);
    return key;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

type Fields = Record<string, string | undefined>;

/** The fields SNS signs for each kind of message, in the order the SNS documentation gives. */
const ORDER: Record<string, string[]> = {
  Notification: ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type'],
  SubscriptionConfirmation: ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'],
};

export function snsBody(
  type: 'Notification' | 'SubscriptionConfirmation',
  fields: Fields,
  options: { key?: Key; version?: '1' | '2'; certUrl?: string } = {},
): string {
  const version = options.version ?? '2';
  const base: Fields = {
    Type: type,
    MessageId: 'sns-msg-1',
    TopicArn: TOPIC,
    Timestamp: '2026-12-28T10:00:00.000Z',
    ...fields,
  };
  const text = ORDER[type]!.filter((name) => base[name] !== undefined)
    .map((name) => `${name}\n${base[name]}\n`)
    .join('');
  const signer = createSign(version === '2' ? 'RSA-SHA256' : 'RSA-SHA1');
  signer.update(text, 'utf8');
  const Signature = signer.sign((options.key ?? signingKey()).privateKey, 'base64');
  return JSON.stringify({ ...base, SignatureVersion: version, Signature, SigningCertURL: options.certUrl ?? CERT_URL });
}

export const certificateFetch = (calls: string[] = [], key: Key = signingKey()): typeof fetch =>
  (async (url: string | URL | Request) => {
    calls.push(String(url));
    return new Response(String(url).includes('SimpleNotificationService') ? key.certificate : 'ok', { status: 200 });
  }) as typeof fetch;

export const notificationFor = (message: unknown, extra: Fields = {}, options = {}): string =>
  snsBody('Notification', { Message: JSON.stringify(message), ...extra }, options);
