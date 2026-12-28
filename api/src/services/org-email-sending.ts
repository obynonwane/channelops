import { getEmailProvider } from './email-providers/registry.js';

/** Whether mail for one organisation is flowing at a provider that keeps reputation apart per organisation. */
export type OrgEmailSending = { state: 'healthy' | 'paused' | 'unused' | 'unknown' };

export async function orgEmailSending(orgId: string): Promise<OrgEmailSending> {
  const tenants = getEmailProvider('ses').tenants;
  if (!tenants || getEmailProvider('ses').configured?.() === false) return { state: 'unused' };
  try {
    const status = await tenants.status(orgId);
    return { state: status === 'none' ? 'unused' : status };
  } catch {
    return { state: 'unknown' };
  }
}
