/**
 * Plan limit helpers — call inside route handlers before creating resources.
 * Throws a plain-English Error if the org is at its plan cap.
 * Callers catch and return 402.
 */

import { eq, count, countDistinct, ne, and } from 'drizzle-orm';
import { orgs, channels, spaces, users, planConfigs } from '../db/index.js';
import type { Db } from '../db/index.js';

export type PlanFeature =
  | 'approval_workflow'
  | 'multiple_spaces'
  | 'white_label'
  | 'branding'
  | 'crm_sync'
  | 'sso'
  | 'scim'
  | 'agent_triggers'
  | 'custom_domain'
  | 'api_access';

type PlanKey = 'trial' | 'starter' | 'pro' | 'growth' | 'scale' | 'enterprise';

const STARTER_FEATURES: PlanFeature[] = ['api_access'];
const PRO_FEATURES: PlanFeature[] = [...STARTER_FEATURES, 'approval_workflow', 'multiple_spaces'];
const GROWTH_FEATURES: PlanFeature[] = [...PRO_FEATURES, 'white_label', 'branding', 'crm_sync'];
const SCALE_FEATURES: PlanFeature[] = [...GROWTH_FEATURES, 'sso', 'scim', 'agent_triggers'];
const ALL_FEATURES: PlanFeature[] = [...SCALE_FEATURES, 'custom_domain'];

type PlanConfig = {
  channels: number;       // non-email channels
  emailContacts: number;  // email channels (counted separately)
  seats: number;
  spaces: number;
  features: PlanFeature[] | 'all';
  label: string;
  upgradeTo: string | null;
};

const PLAN_LIMITS: Record<PlanKey, PlanConfig> = {
  trial:      { channels: 5,        emailContacts: 500,   seats: 3,        spaces: 1,        features: STARTER_FEATURES, label: 'Trial',      upgradeTo: 'Starter' },
  starter:    { channels: 20,       emailContacts: 500,   seats: 3,        spaces: 1,        features: STARTER_FEATURES, label: 'Starter',    upgradeTo: 'Pro' },
  pro:        { channels: 75,       emailContacts: 2000,  seats: 10,       spaces: 3,        features: PRO_FEATURES,     label: 'Pro',        upgradeTo: 'Growth' },
  growth:     { channels: 250,      emailContacts: 10000, seats: 25,       spaces: 10,       features: GROWTH_FEATURES,  label: 'Growth',     upgradeTo: 'Scale' },
  scale:      { channels: 750,      emailContacts: 50000, seats: 75,       spaces: Infinity, features: SCALE_FEATURES,   label: 'Scale',      upgradeTo: 'Enterprise' },
  enterprise: { channels: Infinity, emailContacts: Infinity, seats: Infinity, spaces: Infinity, features: 'all',         label: 'Enterprise', upgradeTo: null },
};

type OrgOverrides = {
  plan: string;
  planOverrideChannels: number | null;
  planOverrideSeats: number | null;
  planOverrideSpaces: number | null;
  planOverrideEmailContacts: number | null;
};

async function getOrgPlan(db: Db, orgId: string): Promise<{ config: PlanConfig; org: OrgOverrides }> {
  const org = await db.query.orgs.findFirst({
    where: eq(orgs.id, orgId),
    columns: { plan: true, planOverrideChannels: true, planOverrideSeats: true, planOverrideSpaces: true, planOverrideEmailContacts: true },
  });
  if (!org) throw new Error('Organisation not found');

  const key = (org.plan in PLAN_LIMITS ? org.plan : 'starter') as PlanKey;
  const hardcoded = PLAN_LIMITS[key]!;

  // Try to load DB-driven limits; fall back to hardcoded if row missing.
  const dbConfig = await db.query.planConfigs.findFirst({
    where: eq(planConfigs.plan, org.plan),
  }).catch(() => null);

  if (dbConfig) {
    const dbFeatures = Array.isArray(dbConfig.features)
      ? (dbConfig.features as string[]).filter((f): f is PlanFeature => f in ({} as Record<PlanFeature, 1>))
      : hardcoded.features;
    const config: PlanConfig = {
      channels:      dbConfig.maxChannels      === -1 ? Infinity : dbConfig.maxChannels,
      emailContacts: dbConfig.maxEmailContacts === -1 ? Infinity : dbConfig.maxEmailContacts,
      seats:         dbConfig.maxSeats         === -1 ? Infinity : dbConfig.maxSeats,
      spaces:        dbConfig.maxSpaces        === -1 ? Infinity : dbConfig.maxSpaces,
      features:      dbFeatures.length > 0 ? dbFeatures : hardcoded.features,
      label:         hardcoded.label,
      upgradeTo:     hardcoded.upgradeTo,
    };
    return { config, org };
  }

  return { config: hardcoded, org };
}

export async function checkChannelLimit(db: Db, orgId: string): Promise<void> {
  const { config, org } = await getOrgPlan(db, orgId);
  const cap = org.planOverrideChannels ?? config.channels;
  if (cap === Infinity) return;

  // Email contacts are counted separately — only non-email channels count here.
  const [row] = await db
    .select({ n: count() })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), ne(channels.platform, 'email')));

  const current = row?.n ?? 0;
  if (current >= cap) {
    const next = config.upgradeTo ? ` Upgrade to ${config.upgradeTo} to connect more.` : '';
    throw new Error(`Your ${config.label} plan allows ${cap} channels.${next}`);
  }
}

export async function checkEmailContactLimit(db: Db, orgId: string): Promise<void> {
  const { config, org } = await getOrgPlan(db, orgId);
  const cap = org.planOverrideEmailContacts ?? config.emailContacts;
  if (cap === Infinity) return;

  const [row] = await db
    .select({ n: count() })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.platform, 'email')));

  const current = row?.n ?? 0;
  if (current >= cap) {
    const next = config.upgradeTo ? ` Upgrade to ${config.upgradeTo} to add more email contacts.` : '';
    throw new Error(`Your ${config.label} plan allows ${cap.toLocaleString()} email contacts.${next}`);
  }
}

export async function checkSeatLimit(db: Db, orgId: string): Promise<void> {
  const { config, org } = await getOrgPlan(db, orgId);
  const cap = org.planOverrideSeats ?? config.seats;
  if (cap === Infinity) return;

  const [row] = await db
    .select({ n: countDistinct(users.id) })
    .from(users)
    .where(eq(users.orgId, orgId));

  const current = row?.n ?? 0;
  if (current >= cap) {
    const next = config.upgradeTo ? ` Upgrade to ${config.upgradeTo} to add more team members.` : '';
    throw new Error(`Your ${config.label} plan allows ${cap} seats.${next}`);
  }
}

export async function checkSpaceLimit(db: Db, orgId: string): Promise<void> {
  const { config, org } = await getOrgPlan(db, orgId);
  const cap = org.planOverrideSpaces ?? config.spaces;
  if (cap === Infinity) return;

  const [row] = await db
    .select({ n: count() })
    .from(spaces)
    .where(eq(spaces.orgId, orgId));

  const current = row?.n ?? 0;
  if (current >= cap) {
    const next = config.upgradeTo ? ` Upgrade to ${config.upgradeTo} to create more workspaces.` : '';
    throw new Error(`Your ${config.label} plan allows ${cap} ${cap === 1 ? 'space' : 'spaces'}.${next}`);
  }
}

export async function checkFeature(db: Db, orgId: string, feature: PlanFeature): Promise<void> {
  const { config } = await getOrgPlan(db, orgId);
  if (config.features === 'all') return;
  if ((config.features as PlanFeature[]).includes(feature)) return;

  const FEATURE_LABELS: Record<PlanFeature, string> = {
    approval_workflow: 'Approval workflow',
    multiple_spaces:   'Multiple spaces',
    white_label:       'White-label branding',
    branding:          'Custom branding (display name and logo)',
    crm_sync:          'CRM sync',
    sso:               'Single sign-on (SSO)',
    scim:              'SCIM provisioning',
    agent_triggers:    'Agent triggers',
    custom_domain:     'Custom domain',
    api_access:        'API access',
  };

  const label = FEATURE_LABELS[feature];
  const next = config.upgradeTo ? ` Upgrade to ${config.upgradeTo} to unlock it.` : '';
  throw new Error(`${label} is not available on the ${config.label} plan.${next}`);
}
