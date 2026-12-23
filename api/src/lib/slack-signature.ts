import { createHmac, timingSafeEqual } from 'crypto';

const MAX_AGE_SECONDS = 300;

/** Checks Slack's request signature: 'stale' for an old timestamp, 'bad' for a signature that does not match. */
export function checkSlackSignature(
  signingSecret: string,
  request: { timestamp: string; signature: string; rawBody: string },
): 'ok' | 'stale' | 'bad' {
  if (Math.abs(Date.now() / 1000 - Number(request.timestamp)) > MAX_AGE_SECONDS) return 'stale';
  const expected =
    'v0=' + createHmac('sha256', signingSecret).update(`v0:${request.timestamp}:${request.rawBody}`).digest('hex');
  const given = Buffer.from(request.signature);
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && timingSafeEqual(given, wanted) ? 'ok' : 'bad';
}
