import { describe, it, expect, afterEach, vi } from 'vitest';
import { assertAllowedUrl, fetchPublicHttpsText, isPublicAddress, safeFetch } from '../lib/safe-fetch.js';

afterEach(() => vi.unstubAllEnvs());

describe('isPublicAddress', () => {
  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '93.184.216.34', '2606:4700:4700::1111', '::ffff:8.8.8.8'])(
    'allows the public address %s',
    (address) => expect(isPublicAddress(address)).toBe(true),
  );

  it.each([
    '127.0.0.1',
    '10.0.0.1',
    '172.16.5.5',
    '172.31.255.255',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    'fd12:3456::1',
    '::ffff:127.0.0.1',
    '::ffff:10.0.0.5',
    'not-an-address',
  ])('refuses %s', (address) => expect(isPublicAddress(address)).toBe(false));
});

describe('assertAllowedUrl', () => {
  it('accepts an https address on the public internet', () => {
    expect(assertAllowedUrl('https://idp.example.com/metadata.xml').hostname).toBe('idp.example.com');
    expect(assertAllowedUrl('https://8.8.8.8/x').hostname).toBe('8.8.8.8');
  });

  it.each([
    ['not a url', /valid web address/],
    ['http://idp.example.com/m.xml', /https/],
    ['ftp://idp.example.com/m.xml', /https/],
    ['https://user:pass@idp.example.com/m.xml', /user name or password/],
    ['https://127.0.0.1/m.xml', /not allowed/],
    ['https://169.254.169.254/latest/meta-data/', /not allowed/],
    ['https://10.1.2.3/m.xml', /not allowed/],
    ['https://[::1]/m.xml', /not allowed/],
    ['https://[::ffff:192.168.0.1]/m.xml', /not allowed/],
  ])('refuses %s', (address, message) => expect(() => assertAllowedUrl(address)).toThrow(message));

  it('allows a private literal address only when the install says so', () => {
    vi.stubEnv('ALLOW_PRIVATE_OUTBOUND', '1');
    expect(assertAllowedUrl('https://10.1.2.3/m.xml').hostname).toBe('10.1.2.3');
  });
});

describe('fetchPublicHttpsText', () => {
  it('refuses a name that resolves to a private address, before connecting', async () => {
    await expect(fetchPublicHttpsText('https://localhost/metadata.xml')).rejects.toThrow(/not allowed/);
  });

  it('refuses a literal private address and a non-https address without any lookup', async () => {
    await expect(fetchPublicHttpsText('https://169.254.169.254/latest/meta-data/')).rejects.toThrow(/not allowed/);
    await expect(fetchPublicHttpsText('http://idp.example.com/m.xml')).rejects.toThrow(/https/);
  });

  it('goes through to the network when the install allows private addresses', async () => {
    vi.stubEnv('ALLOW_PRIVATE_OUTBOUND', '1');
    const error = (await fetchPublicHttpsText('https://localhost:1/m.xml').catch((e: unknown) => e)) as Error & {
      code?: string;
    };
    expect(error).toBeInstanceOf(Error);
    expect(error.message).not.toMatch(/not allowed/);
    expect(error.code).toBe('ECONNREFUSED');
  });
});

describe('safeFetch', () => {
  it('refuses private, loopback and metadata addresses for any method, before connecting', async () => {
    for (const url of [
      'https://127.0.0.1/hook',
      'https://10.0.0.5/hook',
      'https://169.254.169.254/latest/meta-data/',
    ]) {
      await expect(safeFetch(url, { method: 'POST', body: '{}' })).rejects.toThrow(/not allowed/);
    }
    await expect(safeFetch('https://localhost/hook', { method: 'POST', body: '{}' })).rejects.toThrow(/not allowed/);
  });

  it('refuses http:// unless the caller allows it, and still refuses a private address when it does', async () => {
    await expect(safeFetch('http://idp.example.com/x')).rejects.toThrow(/https/);
    await expect(safeFetch('http://169.254.169.254/x', { allowHttp: true })).rejects.toThrow(/not allowed/);
    await expect(safeFetch('http://localhost/x', { allowHttp: true })).rejects.toThrow(/not allowed/);
    await expect(safeFetch('ftp://example.com/x', { allowHttp: true })).rejects.toThrow(/http/);
  });

  it('returns the answer of a server the install allows, whatever the status, with the body readable', async () => {
    const { createServer } = await import('node:http');
    const received: { method: string | undefined; body: string; type: string | undefined }[] = [];
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        received.push({ method: req.method, body, type: req.headers['content-type'] });
        res.statusCode = body === 'fail' ? 500 : 201;
        res.setHeader('x-test', 'yes');
        res.end(JSON.stringify({ echoed: body }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    vi.stubEnv('ALLOW_PRIVATE_OUTBOUND', '1');
    try {
      const ok = await safeFetch(`http://127.0.0.1:${port}/hook`, {
        method: 'POST',
        allowHttp: true,
        headers: { 'Content-Type': 'application/json' },
        body: '{"a":1}',
      });
      expect(ok.status).toBe(201);
      expect(ok.ok).toBe(true);
      expect(ok.headers.get('x-test')).toBe('yes');
      expect(await ok.json()).toEqual({ echoed: '{"a":1}' });
      const failed = await safeFetch(`http://127.0.0.1:${port}/hook`, {
        method: 'POST',
        allowHttp: true,
        body: 'fail',
      });
      expect(failed.status).toBe(500);
      expect(failed.ok).toBe(false);
      const form = new FormData();
      form.append('file', new Blob(['hello']), 'a.txt');
      await safeFetch(`http://127.0.0.1:${port}/hook`, { method: 'POST', allowHttp: true, body: form });
      expect(received.at(-1)?.type).toMatch(/^multipart\/form-data; boundary=/);
      expect(received.map((r) => r.method)).toEqual(['POST', 'POST', 'POST']);
    } finally {
      server.close();
    }
  });
});
