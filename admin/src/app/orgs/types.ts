import type { Tone } from '@/components/ui';

export type Org = {
  id: string;
  slug: string;
  name: string;
  plan: string;
  trialEndsAt: string | null;
  trialPausedAt: string | null;
  trialPausedReason: string | null;
  emergencyStopActive: boolean;
  suspendedAt: string | null;
  suspendedReason: string | null;
  createdAt: string;
};

export type OrgDetail = Org & { memberCount: number };

export type TrialEvent = {
  id: string;
  eventType: string;
  daysAdded: number | null;
  actorRole: string;
  reason: string | null;
  createdAt: string;
};

export type OrgFeatureOverride = {
  id: string;
  flag: string;
  enabled: boolean;
  reason: string;
  expiresAt: string | null;
  actorEmail: string | null;
  createdAt: string;
};

export type GlobalFlags = {
  flags: Record<string, Record<string, boolean>>;
  tiers: string[];
  flagNames: string[];
};

export type Tab = 'overview' | 'trial' | 'billing' | 'featureFlags' | 'overrideHistory' | 'members';

export const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'trial', label: 'Trial' },
  { id: 'billing', label: 'Billing' },
  { id: 'featureFlags', label: 'Feature flags' },
  { id: 'overrideHistory', label: 'Override history' },
  { id: 'members', label: 'Members' },
];

export const PLANS: Record<string, { label: string; tone: Tone }> = {
  trial: { label: 'Trial', tone: 'idle' },
  seat: { label: 'Seat', tone: 'good' },
  starter: { label: 'Starter', tone: 'idle' },
  pro: { label: 'Pro', tone: 'idle' },
  growth: { label: 'Growth', tone: 'idle' },
  scale: { label: 'Scale', tone: 'idle' },
};

export const ASSIGNABLE_PLANS = ['trial', 'seat'];

export const PAUSE_TYPES = [
  { value: 'whatsapp_pending', label: 'WhatsApp approval pending' },
  { value: 'sms_10dlc', label: 'SMS 10DLC registration' },
  { value: 'email_dns', label: 'Email DNS verification' },
  { value: 'teams_approval', label: 'Teams app approval' },
  { value: 'other', label: 'Other' },
];

export const planOf = (plan: string) => PLANS[plan] ?? { label: plan, tone: 'idle' as Tone };

export type OrgCtx = {
  org: OrgDetail;
  superAdmin: boolean;
  patch: (selected: Partial<OrgDetail>, list?: Partial<Org>) => void;
  notify: (message: string) => void;
};
