import { createVerify, X509Certificate } from 'node:crypto';
import { z } from 'zod';
import { InvalidPayloadError, InvalidSignatureError, NotConfiguredError } from './provider.js';

const envelope = z.object({
  Type: z.enum(['Notification', 'SubscriptionConfirmation', 'UnsubscribeConfirmation']),
  MessageId: z.string(),
  TopicArn: z.string(),
  Message: z.string(),
  Timestamp: z.string(),
  Signature: z.string(),
  SignatureVersion: z.enum(['1', '2']),
  SigningCertURL: z.string(),
  Subject: z.string().optional(),
  SubscribeURL: z.string().optional(),
  Token: z.string().optional(),
});

export type SnsMessage = z.infer<typeof envelope>;

const AMAZON_HTTPS = /^https:\/\/sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?\//;
const CERT_URL = /^https:\/\/sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?\/SimpleNotificationService-[A-Za-z0-9]+\.pem$/;
const FETCH_TIMEOUT_MS = 5000;

/** The topics we accept messages from. Without any, the webhook cannot tell AWS from anybody else. */
export function allowedTopics(): string[] {
  const topics = (process.env['SES_SNS_TOPIC_ARNS'] ?? '')
    .split(',')
    .map((arn) => arn.trim())
    .filter(Boolean);
  if (topics.length === 0) throw new NotConfiguredError('SES_SNS_TOPIC_ARNS is not configured');
  return topics;
}

export function readEnvelope(rawBody: string): SnsMessage {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    throw new InvalidPayloadError();
  }
  const parsed = envelope.safeParse(json);
  if (!parsed.success) throw new InvalidPayloadError();
  return parsed.data;
}

/** The text SNS signed: the fields it names for this kind of message, each as `Name\nValue\n`, in this order. */
function signedText(m: SnsMessage): string {
  const names =
    m.Type === 'Notification'
      ? ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type']
      : ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'];
  return names
    .filter((name) => (m as Record<string, unknown>)[name] !== undefined)
    .map((name) => `${name}\n${(m as Record<string, unknown>)[name] as string}\n`)
    .join('');
}

const MAX_CERTIFICATES = 8;
const certificates = new Map<string, string>();

async function certificateFor(url: string, fetchImpl: typeof fetch): Promise<string> {
  const known = certificates.get(url);
  if (known) return known;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`The signing certificate could not be fetched (${res.status})`);
  const pem = await res.text();
  if (certificates.size >= MAX_CERTIFICATES) certificates.delete(certificates.keys().next().value as string);
  certificates.set(url, pem);
  return pem;
}

/** Throws InvalidSignatureError unless the message came from one of our topics and Amazon SNS signed it. */
export async function verifySns(m: SnsMessage, fetchImpl: typeof fetch): Promise<void> {
  if (!allowedTopics().includes(m.TopicArn)) throw new InvalidSignatureError();
  if (!CERT_URL.test(m.SigningCertURL)) throw new InvalidSignatureError();
  const verifier = createVerify(m.SignatureVersion === '2' ? 'RSA-SHA256' : 'RSA-SHA1');
  verifier.update(signedText(m), 'utf8');
  const pem = await certificateFor(m.SigningCertURL, fetchImpl);
  let valid = false;
  try {
    const certificate = new X509Certificate(pem);
    valid =
      Date.now() < Date.parse(certificate.validTo) && verifier.verify(certificate.publicKey, m.Signature, 'base64');
  } catch {
    valid = false;
  }
  if (!valid) throw new InvalidSignatureError();
}

/** Confirms a subscription to one of our topics by opening the address SNS gave, which must be an Amazon SNS address. */
export async function confirmSubscription(m: SnsMessage, fetchImpl: typeof fetch): Promise<void> {
  if (!m.SubscribeURL || !AMAZON_HTTPS.test(m.SubscribeURL)) throw new InvalidSignatureError();
  const res = await fetchImpl(m.SubscribeURL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`The subscription could not be confirmed (${res.status})`);
}
