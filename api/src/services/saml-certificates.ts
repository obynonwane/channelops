import { X509Certificate } from 'node:crypto';

const KEY_DESCRIPTOR = /<(?:[\w-]+:)?KeyDescriptor\b([^>]*)>([\s\S]*?)<\/(?:[\w-]+:)?KeyDescriptor>/g;
const CERTIFICATE = /<(?:[\w-]+:)?X509Certificate\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?X509Certificate>/g;
const PEM_BLOCK = /-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/g;

function toPem(base64: string): string | null {
  const body = base64.replace(/\s+/g, '');
  if (!body) return null;
  const lines = body.match(/.{1,64}/g) ?? [];
  const pem = `-----BEGIN CERTIFICATE-----\n${lines.join('\n')}\n-----END CERTIFICATE-----`;
  try {
    new X509Certificate(pem);
    return pem;
  } catch {
    return null;
  }
}

/** Every certificate in a provider's metadata that is for signing (or not marked), none that is for encryption. */
export function readSigningCertificates(metadataXml: string): string[] {
  const found = new Set<string>();
  for (const descriptor of metadataXml.matchAll(KEY_DESCRIPTOR)) {
    if (/\buse\s*=\s*["']encryption["']/.test(descriptor[1] ?? '')) continue;
    for (const cert of (descriptor[2] ?? '').matchAll(CERTIFICATE)) {
      const pem = toPem(cert[1] ?? '');
      if (pem) found.add(pem);
    }
  }
  return [...found];
}

/** The saved value as a list of certificates: one PEM block after another, or an older single value in either form. */
export function savedCertificates(stored: string | null | undefined): string[] {
  if (!stored?.trim()) return [];
  const blocks = [...stored.matchAll(PEM_BLOCK)].map((m) => toPem(m[1] ?? ''));
  if (blocks.length > 0) return blocks.filter((p): p is string => p !== null);
  const single = toPem(stored);
  return single ? [single] : [stored.trim()];
}

export function joinCertificates(pems: string[]): string {
  return pems.join('\n');
}

/** When the certificate that stays valid longest expires, so a rotation in progress does not raise a false alarm. */
export function latestCertificateExpiry(stored: string | null | undefined): Date | null {
  let latest: Date | null = null;
  for (const pem of savedCertificates(stored)) {
    try {
      const expires = new Date(new X509Certificate(pem).validTo);
      if (!Number.isNaN(expires.getTime()) && (!latest || expires > latest)) latest = expires;
    } catch {
      continue;
    }
  }
  return latest;
}
