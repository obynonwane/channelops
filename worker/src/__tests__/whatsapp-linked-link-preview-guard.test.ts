import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fetchPreview } from '../lib/whatsapp-linked/link-preview.js';
import { safeFetch } from '../lib/safe-fetch.js';

describe('a link to our own network', () => {
  it.each([
    'https://127.0.0.1/',
    'https://localhost/',
    'https://10.0.0.5/',
    'https://172.16.0.1/',
    'https://192.168.1.1/',
    'https://169.254.169.254/latest/meta-data/',
    'https://100.64.0.1/',
    'https://0.0.0.0/',
    'https://224.0.0.1/',
    'https://[::1]/',
    'https://[::ffff:10.0.0.1]/',
    'https://[::ffff:127.0.0.1]/',
    'https://[fe80::1]/',
    'https://[fc00::1]/',
    'https://[ff02::1]/',
  ])('gets no card, and nothing is requested: %s', async (url) => {
    expect(await fetchPreview(url)).toBeNull();
  });

  it('gets no card on a port that is not 80 or 443', async () => {
    expect(await fetchPreview('https://example.com:8443/')).toBeNull();
  });
});

describe('fetching with a size cut and standard ports only', () => {
  let server: http.Server;
  let base: string;
  let other: http.Server;

  beforeAll(async () => {
    vi.stubEnv('ALLOW_PRIVATE_OUTBOUND', '1');
    other = http.createServer((_req, res) => res.end('other'));
    await new Promise<void>((ok) => other.listen(0, '127.0.0.1', ok));
    const otherPort = (other.address() as AddressInfo).port;
    server = http.createServer((req, res) => {
      if (req.url === '/big') return void res.end('x'.repeat(5000));
      if (req.url === '/redirect') return void res.writeHead(302, { location: `http://127.0.0.1:${otherPort}/` }).end();
      res.end('ok');
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    await new Promise((ok) => server.close(ok));
    await new Promise((ok) => other.close(ok));
  });

  it('keeps the first bytes of a body over the limit when asked to, and refuses it otherwise', async () => {
    const cut = await safeFetch(`${base}/big`, { allowHttp: true, maxBytes: 1000, truncate: true });
    expect((await cut.text()).length).toBe(1000);
    await expect(safeFetch(`${base}/big`, { allowHttp: true, maxBytes: 1000 })).rejects.toThrow(/too large/);
  });

  it('refuses a port other than 80 and 443 when asked to, and on a redirect too', async () => {
    await expect(safeFetch(`${base}/x`, { allowHttp: true, standardPortsOnly: true })).rejects.toThrow(
      /port that is not allowed/,
    );
    expect(await (await safeFetch(`${base}/x`, { allowHttp: true })).text()).toBe('ok');
    await expect(
      safeFetch(`${base}/redirect`, { allowHttp: true, followRedirects: true, standardPortsOnly: true }),
    ).rejects.toThrow(/port that is not allowed/);
  });
});
