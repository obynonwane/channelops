import { describe, it, expect } from 'vitest';
import { generate } from 'selfsigned';
import {
  joinCertificates,
  latestCertificateExpiry,
  readSigningCertificates,
  savedCertificates,
} from '../services/saml-certificates.js';

async function cert(days: number) {
  const now = new Date();
  const pems = await generate([{ name: 'commonName', value: 'idp' }], {
    keySize: 2048,
    algorithm: 'sha256',
    notBeforeDate: new Date(now.getTime() - 86_400_000),
    notAfterDate: new Date(now.getTime() + days * 86_400_000),
  });
  return pems.cert;
}

const body = (pem: string) => pem.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
const key = (use: string | null, pem: string, prefix = '') =>
  `<${prefix}KeyDescriptor${use ? ` use="${use}"` : ''}><ds:KeyInfo><ds:X509Data><ds:X509Certificate>${body(pem)}</ds:X509Certificate></ds:X509Data></ds:KeyInfo></${prefix}KeyDescriptor>`;

describe('readSigningCertificates', () => {
  it('keeps every signing certificate and those not marked, and drops encryption ones', async () => {
    const [a, b, c, enc] = [await cert(30), await cert(60), await cert(90), await cert(120)];
    const xml = `<EntityDescriptor><IDPSSODescriptor>${key('signing', a)}${key('signing', b)}${key(null, c)}${key('encryption', enc)}</IDPSSODescriptor></EntityDescriptor>`;
    const found = readSigningCertificates(xml);
    expect(found).toHaveLength(3);
    expect(found.join('')).toContain(body(a).slice(0, 40));
    expect(found.join('')).not.toContain(body(enc).slice(0, 40));
  });

  it('reads metadata whose tags carry a prefix', async () => {
    const a = await cert(30);
    expect(
      readSigningCertificates(`<md:EntityDescriptor>${key('signing', a, 'md:')}</md:EntityDescriptor>`),
    ).toHaveLength(1);
  });

  it('finds nothing in metadata with no usable certificate', async () => {
    const enc = await cert(30);
    expect(readSigningCertificates(`<EntityDescriptor>${key('encryption', enc)}</EntityDescriptor>`)).toEqual([]);
    expect(readSigningCertificates('<EntityDescriptor/>')).toEqual([]);
    expect(
      readSigningCertificates(
        '<KeyDescriptor use="signing"><X509Certificate>not a certificate</X509Certificate></KeyDescriptor>',
      ),
    ).toEqual([]);
  });

  it('does not list the same certificate twice', async () => {
    const a = await cert(30);
    expect(readSigningCertificates(`${key('signing', a)}${key(null, a)}`)).toHaveLength(1);
  });
});

describe('savedCertificates', () => {
  it('reads several saved certificates, a single PEM and an older bare value', async () => {
    const [a, b] = [await cert(30), await cert(60)];
    expect(savedCertificates(joinCertificates(savedCertificates(`${a}\n${b}`)))).toHaveLength(2);
    expect(savedCertificates(a)).toHaveLength(1);
    expect(savedCertificates(body(a))).toHaveLength(1);
  });

  it('gives an empty list for nothing saved', () => {
    expect(savedCertificates(null)).toEqual([]);
    expect(savedCertificates('  ')).toEqual([]);
  });
});

describe('latestCertificateExpiry', () => {
  it('is the date the longest-lasting certificate expires, so a rotation does not raise a false alarm', async () => {
    const [soon, later] = [await cert(10), await cert(200)];
    const expiry = latestCertificateExpiry(`${soon}\n${later}`)!;
    const days = (expiry.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(190);
    expect(days).toBeLessThan(201);
  });

  it('is null for nothing saved or an unreadable value', () => {
    expect(latestCertificateExpiry(null)).toBeNull();
    expect(latestCertificateExpiry('garbage')).toBeNull();
  });
});
