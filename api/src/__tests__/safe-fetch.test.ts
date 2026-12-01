import { describe, it, expect, afterEach, vi } from 'vitest';
import { assertAllowedUrl, fetchPublicHttpsText, isPublicAddress } from '../lib/safe-fetch.js';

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
