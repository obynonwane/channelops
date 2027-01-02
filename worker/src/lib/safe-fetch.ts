import { lookup as dnsLookup } from 'node:dns';
import http from 'node:http';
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

function checkProtocol(url: URL, allowHttp: boolean) {
  if (url.protocol === 'https:' || (allowHttp && url.protocol === 'http:')) return;
  throw new Error(
    allowHttp ? 'The address must start with http:// or https://.' : 'The address must start with https://.',
  );
}

/** Throws a plain-English error when the URL is not one we are willing to call. `allowHttp` also accepts http://. */
export function assertAllowedUrl(raw: string, allowHttp = false): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('That is not a valid web address.');
  }
  checkProtocol(url, allowHttp);
  if (url.username || url.password) throw new Error('The address must not contain a user name or password.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) !== 0 && !privateAllowed() && !isPublicAddress(host)) {
    throw new Error('That address is not allowed: it points at a private or internal network.');
  }
  return url;
}

type Hop =
  | { kind: 'body'; status: number; headers: Record<string, string>; body: Buffer }
  | { kind: 'redirect'; status: number; headers: Record<string, string>; location: string };

type RequestSpec = {
  method: string;
  headers: Record<string, string>;
  body: Buffer | undefined;
  allowHttp: boolean;
  truncate: boolean;
};

function flattenHeaders(raw: http.IncomingHttpHeaders): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(raw)) {
    if (value !== undefined) headers[name] = Array.isArray(value) ? value.join(', ') : value;
  }
  return headers;
}

/** Collects a response body. Over the limit it either stops and keeps what it has (truncate) or fails the request. */
function readBody(
  res: http.IncomingMessage,
  limit: { maxBytes: number; truncate: boolean },
  then: { done: (body: Buffer) => void; fail: () => void },
): void {
  const chunks: Buffer[] = [];
  let size = 0;
  let failed = false;
  res.on('data', (chunk: Buffer) => {
    size += chunk.length;
    if (size <= limit.maxBytes) return void chunks.push(chunk);
    if (!limit.truncate) {
      failed = true;
      return then.fail();
    }
    chunks.push(chunk.subarray(0, chunk.length - (size - limit.maxBytes)));
    res.destroy();
    then.done(Buffer.concat(chunks));
  });
  res.on('end', () => {
    if (!failed) then.done(Buffer.concat(chunks));
  });
}

function requestOnce(url: URL, spec: RequestSpec, timeoutMs: number, maxBytes: number): Promise<Hop> {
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
    const client = url.protocol === 'http:' ? http : https;
    const req = client.request(
      url,
      {
        method: spec.method,
        headers: { ...spec.headers, ...(spec.body && { 'Content-Length': String(spec.body.length) }) },
        lookup: guardedLookup as unknown as https.RequestOptions['lookup'],
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const headers = flattenHeaders(res.headers);
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ kind: 'redirect', status, headers, location: res.headers.location });
        }
        const done = (body: Buffer) => resolve({ kind: 'body', status, headers, body });
        readBody(
          res,
          { maxBytes, truncate: spec.truncate },
          {
            done,
            fail: () => {
              req.destroy();
              reject(new Error('The response is too large.'));
            },
          },
        );
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    req.end(spec.body);
  });
}

export type SafeRequestInit = {
  method?: string;
  headers?: Record<string, string>;
  body?: string | URLSearchParams | FormData | Buffer;
  timeoutMs?: number;
  maxBytes?: number;
  allowHttp?: boolean;
  /** Follow redirects (GET and HEAD only, a few hops, each checked). Off by default: a webhook that redirects is not followed. */
  followRedirects?: boolean;
  /** A body over `maxBytes` is cut there and returned, not refused. */
  truncate?: boolean;
  /** Only ports 80 and 443, on every hop. */
  standardPortsOnly?: boolean;
};

/** Turns any request body into bytes plus the content type it implies (a FormData gets its multipart boundary). */
async function encodeBody(
  body: SafeRequestInit['body'],
): Promise<{ bytes: Buffer | undefined; contentType: string | null }> {
  if (body === undefined) return { bytes: undefined, contentType: null };
  if (Buffer.isBuffer(body)) return { bytes: body, contentType: null };
  const wrapped = new Response(body);
  return { bytes: Buffer.from(await wrapped.arrayBuffer()), contentType: wrapped.headers.get('content-type') };
}

function resolveOptions(init: SafeRequestInit) {
  const method = (init.method ?? 'GET').toUpperCase();
  return {
    method,
    timeoutMs: init.timeoutMs ?? 10_000,
    maxBytes: init.maxBytes ?? 5_000_000,
    allowHttp: init.allowHttp ?? false,
    truncate: init.truncate ?? false,
    standardPorts: init.standardPortsOnly ?? false,
    follow: Boolean(init.followRedirects) && (method === 'GET' || method === 'HEAD'),
  };
}

/**
 * `fetch` for a URL a customer supplied: it refuses private, loopback and link-local addresses, any method, headers and
 * body, and a standard `Response` back, so a call site changes only its function name. A non-2xx answer is returned, not
 * thrown. Throws when the address is not allowed, the body is too large, or the server takes too long.
 */
export async function safeFetch(raw: string, init: SafeRequestInit = {}): Promise<Response> {
  const { timeoutMs, maxBytes, allowHttp, method, follow, truncate, standardPorts } = resolveOptions(init);
  const { bytes, contentType } = await encodeBody(init.body);
  const headers = { ...(contentType && { 'Content-Type': contentType }), ...init.headers };
  let url = assertAllowedUrl(raw, allowHttp);
  for (let hop = 0; hop <= 3; hop++) {
    if (standardPorts) assertStandardPort(url);
    const result = await requestOnce(url, { method, headers, body: bytes, allowHttp, truncate }, timeoutMs, maxBytes);
    if (result.kind === 'redirect' && follow) {
      url = assertAllowedUrl(new URL(result.location, url).toString(), allowHttp);
      continue;
    }
    return toResponse(result);
  }
  throw new Error('Too many redirects.');
}

function assertStandardPort(url: URL): void {
  if (url.port !== '' && url.port !== '80' && url.port !== '443')
    throw new Error('That address uses a port that is not allowed.');
}

function toResponse(hop: Hop): Response {
  const empty = hop.kind === 'redirect' || [204, 205, 304].includes(hop.status);
  return new Response(empty ? null : new Uint8Array(hop.kind === 'body' ? hop.body : []), {
    status: hop.status,
    headers: hop.headers,
  });
}
