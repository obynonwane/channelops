import type { Db } from '../db/index.js';
import { getOrgPlan } from '../repositories/plan-limits.js';

export type EnterpriseFeature = 'sso' | 'scim' | 'custom_domain';

const LABELS: Record<EnterpriseFeature, string> = {
  sso: 'Single sign-on (SSO)',
  scim: 'SCIM provisioning',
  custom_domain: 'A custom domain',
};

/** Throws a plain-English error unless the organisation is on the Enterprise plan. */
export async function requireEnterprise(db: Db, orgId: string, feature: EnterpriseFeature): Promise<void> {
  if ((await getOrgPlan(db, orgId)) === 'enterprise') return;
  throw new Error(`${LABELS[feature]} is only available on the Enterprise plan. Contact us to switch.`);
}
