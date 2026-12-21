import type { Db } from '../db/index.js';
import { getOrgPlan } from '../repositories/plan-limits.js';

export type EnterpriseFeature = 'custom_domain' | 'sso';

const LABELS: Record<EnterpriseFeature, string> = {
  custom_domain: 'A custom domain',
  sso: 'Single sign-on',
};

/** Throws a plain-English error unless the organisation is on the Enterprise plan. */
export async function requireEnterprise(db: Db, orgId: string, feature: EnterpriseFeature): Promise<void> {
  if ((await getOrgPlan(db, orgId)) === 'enterprise') return;
  throw new Error(`${LABELS[feature]} is only available on the Enterprise plan. Contact us to switch.`);
}
