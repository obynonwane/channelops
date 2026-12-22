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
    const xml = `<EntityDescriptor entityID="idp"><IDPSSODescriptor>${key('signing', a)}${key('signing', b)}${key(null, c)}${key('encryption', enc)}</IDPSSODescriptor></EntityDescriptor>`;
    const found = readSigningCertificates(xml);
    expect(found).toHaveLength(3);
    expect(found.join('')).toContain(body(a).slice(0, 40));
    expect(found.join('')).not.toContain(body(enc).slice(0, 40));
  });

  it('reads metadata whose tags carry a prefix', async () => {
    const a = await cert(30);
    expect(
      readSigningCertificates(
        `<md:EntityDescriptor entityID="idp"><md:IDPSSODescriptor>${key('signing', a, 'md:')}</md:IDPSSODescriptor></md:EntityDescriptor>`,
      ),
    ).toHaveLength(1);
  });

  it('finds nothing in metadata with no usable certificate', async () => {
    const enc = await cert(30);
    expect(
      readSigningCertificates(
        `<EntityDescriptor entityID="idp"><IDPSSODescriptor>${key('encryption', enc)}</IDPSSODescriptor></EntityDescriptor>`,
      ),
    ).toEqual([]);
    expect(readSigningCertificates('<EntityDescriptor/>')).toEqual([]);
    expect(
      readSigningCertificates(
        '<IDPSSODescriptor><KeyDescriptor use="signing"><X509Certificate>not a certificate</X509Certificate></KeyDescriptor></IDPSSODescriptor>',
      ),
    ).toEqual([]);
  });

  it('does not list the same certificate twice', async () => {
    const a = await cert(30);
    expect(
      readSigningCertificates(
        `<EntityDescriptor entityID="idp"><IDPSSODescriptor>${key('signing', a)}${key(null, a)}</IDPSSODescriptor></EntityDescriptor>`,
      ),
    ).toHaveLength(1);
  });
});

describe('which keys in the metadata are trusted', () => {
  it('ignores keys of a service provider, of a comment, and of another entity in a federation file', async () => {
    const [mine, sp, other, commented] = [await cert(30), await cert(30), await cert(30), await cert(30)];
    const xml = `<EntitiesDescriptor>
      <EntityDescriptor entityID="other"><IDPSSODescriptor>${key('signing', other)}</IDPSSODescriptor></EntityDescriptor>
      <EntityDescriptor entityID="mine">
        <IDPSSODescriptor>${key('signing', mine)}<!-- ${key('signing', commented)} --></IDPSSODescriptor>
        <SPSSODescriptor>${key('signing', sp)}</SPSSODescriptor>
      </EntityDescriptor></EntitiesDescriptor>`;
    const found = readSigningCertificates(xml, 'mine');
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(body(mine).slice(0, 40));
  });

  it('trusts nothing from a federation file when the saved entity is not in it', async () => {
    const [a, b] = [await cert(30), await cert(30)];
    const xml = `<EntitiesDescriptor><EntityDescriptor entityID="x"><IDPSSODescriptor>${key('signing', a)}</IDPSSODescriptor></EntityDescriptor><EntityDescriptor entityID="y"><IDPSSODescriptor>${key('signing', b)}</IDPSSODescriptor></EntityDescriptor></EntitiesDescriptor>`;
    expect(readSigningCertificates(xml, 'z')).toEqual([]);
    expect(readSigningCertificates(xml)).toEqual([]);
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
