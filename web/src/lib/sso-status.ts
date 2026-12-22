const DAY_MS = 86_400_000;
export const CERTIFICATE_WARNING_DAYS = 30;

export type CertificateState = 'fine' | 'expiring' | 'expired';

export function certificateState(expiresAt: string | null | undefined, now = Date.now()): CertificateState {
  if (!expiresAt) return 'fine';
  const left = new Date(expiresAt).getTime() - now;
  if (left <= 0) return 'expired';
  return left <= CERTIFICATE_WARNING_DAYS * DAY_MS ? 'expiring' : 'fine';
}

export function testResultFromAddress(search: string): 'tested' | 'failed' | null {
  const value = new URLSearchParams(search).get('sso');
  return value === 'tested' || value === 'failed' ? value : null;
}
