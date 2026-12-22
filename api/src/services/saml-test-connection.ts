import { inflateRawSync } from 'node:zlib';
import type { Db } from '../db/index.js';
import { markSsoTested, type SsoConfigRow } from '../repositories/sso-configs.js';
import { DbCacheProvider } from './saml-cache-provider.js';
import { createSamlClient, SAML_REQUEST_LIFETIME_MS } from './saml-client.js';
import { isCompanyEmail, validateReply } from './saml-reply.js';

const MARKER = 'test:';

const cacheFor = (db: Db, orgId: string) => new DbCacheProvider(db, orgId, SAML_REQUEST_LIFETIME_MS);

function requestIdOf(redirectUrl: string): string {
  const request = new URL(redirectUrl).searchParams.get('SAMLRequest') ?? '';
  const xml = inflateRawSync(Buffer.from(request, 'base64')).toString('utf8');
  return /\bID="([^"]+)"/.exec(xml)?.[1] ?? '';
}

function replyIsAnswerTo(samlResponse: string): string | null {
  const xml = Buffer.from(samlResponse, 'base64').toString('utf8');
  return /\bInResponseTo="([^"]+)"/.exec(xml)?.[1] ?? null;
}

/** The address to send the admin to at the provider, for a sign-in that only tests the connection. */
export async function startTestSignIn(db: Db, orgId: string, config: SsoConfigRow, userId: string): Promise<string> {
  const url = await createSamlClient(db, orgId, config).getAuthorizeUrlAsync('', undefined);
  const id = requestIdOf(url);
  if (!id) throw new Error('Could not start the test');
  await cacheFor(db, orgId).saveAsync(`${MARKER}${id}`, userId);
  return url;
}

/** True when the reply answers a request that was started as a test. */
export async function isTestReply(db: Db, orgId: string, samlResponse: string): Promise<boolean> {
  const id = replyIsAnswerTo(samlResponse);
  return !!id && (await cacheFor(db, orgId).getAsync(`${MARKER}${id}`)) !== null;
}

/**
 * Runs every check a real sign-in runs, including the email domain, but creates no account and no session.
 * Records the time of a pass. The test is used up either way.
 */
export async function finishTestSignIn(
  db: Db,
  orgId: string,
  config: SsoConfigRow,
  samlResponse: string,
): Promise<'tested' | 'failed'> {
  const id = replyIsAnswerTo(samlResponse);
  if (id) await cacheFor(db, orgId).consumeAsync(`${MARKER}${id}`);
  try {
    const profile = await validateReply(db, orgId, config, samlResponse);
    if (!isCompanyEmail(config, profile?.nameID ?? profile?.email)) return 'failed';
  } catch (err) {
    console.error('[saml] test sign-in failed:', err);
    return 'failed';
  }
  await markSsoTested(db, orgId);
  return 'tested';
}
