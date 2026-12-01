import { lookup as dnsLookup } from 'node:dns';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { LookupAddress } from 'node:dns';

/**
 * Fetching a URL that a customer typed, from our servers. It must never reach our own network: loopback, private and
 * link-local ranges (including the cloud metadata address 169.254.169.254) are refused. The check runs when the socket
 * connects, on the address actually used, so a name that resolves to a public address when checked and a private one
 * when connected (DNS rebinding) is refused too.
 *
 * Set `ALLOW_PRIVATE_OUTBOUND=1` for a self-hosted install or local development where the target is meant to be private.
 */

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6');
}

const privateAllowed = () => process.env['ALLOW_PRIVATE_OUTBOUND'] === '1';

/** True when the address is on the public internet. An IPv4 address inside an IPv6 one (::ffff:a.b.c.d) is judged as IPv4. */
export function isPublicAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  const ip = mapped?.[1] ?? address;
  const family = isIP(ip);
  if (family === 0) return false;
  return !blocked.check(ip, family === 4 ? 'ipv4' : 'ipv6');
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

function guardedLookup(hostname: string, options: { all?: boolean; family?: number }, callback: LookupCallback) {
  dnsLookup(hostname, { all: true, family: options.family ?? 0 }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    if (!privateAllowed() && addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(
        Object.assign(new Error('That address is not allowed: it points at a private or internal network.'), {
          code: 'EBLOCKED',
        }),
        '',
        0,
      );
    }
    const first = addresses[0];
    if (!first) return callback(Object.assign(new Error('No address found'), { code: 'ENOTFOUND' }), '', 0);
    return options.all ? callback(null, addresses) : callback(null, first.address, first.family);
  });
}

export type SafeFetchOptions = { timeoutMs?: number; maxBytes?: number; maxRedirects?: number };

/** Throws a plain-English error when the URL is not one we are willing to call. */
export function assertAllowedUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('That is not a valid web address.');
  }
  if (url.protocol !== 'https:') throw new Error('The address must start with https://.');
  if (url.username || url.password) throw new Error('The address must not contain a user name or password.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) !== 0 && !privateAllowed() && !isPublicAddress(host)) {
    throw new Error('That address is not allowed: it points at a private or internal network.');
  }
  return url;
}

/**
 * GET a public https URL and return its body as text. Redirects are followed a few times and each hop is checked the
 * same way. Throws when the address is not allowed, the server answers with an error, the body is too large, or it takes
 * too long.
 */
export async function fetchPublicHttpsText(raw: string, options: SafeFetchOptions = {}): Promise<string> {
  const { timeoutMs = 5000, maxBytes = 1_000_000, maxRedirects = 3 } = options;
  let url = assertAllowedUrl(raw);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const result = await requestOnce(url, timeoutMs, maxBytes);
    if (result.kind === 'redirect') {
      url = assertAllowedUrl(new URL(result.location, url).toString());
      continue;
    }
    return result.body;
  }
  throw new Error('Too many redirects.');
}

type Hop = { kind: 'body'; body: string } | { kind: 'redirect'; location: string };

function requestOnce(url: URL, timeoutMs: number, maxBytes: number): Promise<Hop> {
  return new Promise((resolveHop, rejectHop) => {
    // One deadline for the whole hop: a socket idle timeout alone is never reached by a server that drips bytes.
    const deadline = setTimeout(() => req.destroy(new Error('The server took too long to answer.')), timeoutMs);
    const resolve = (hop: Hop) => {
      clearTimeout(deadline);
      resolveHop(hop);
    };
    const reject = (error: Error) => {
      clearTimeout(deadline);
      rejectHop(error);
    };
    const req = https.get(url, { lookup: guardedLookup as unknown as https.RequestOptions['lookup'] }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        return resolve({ kind: 'redirect', location: res.headers.location });
      }
      if (status < 200 || status >= 300) {
        res.resume();
        return reject(new Error(`The server answered with status ${status}.`));
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) {
          req.destroy(new Error('The response is too large.'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ kind: 'body', body: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('error', reject);
  });
}
