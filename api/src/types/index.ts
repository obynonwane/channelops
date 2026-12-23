export const PLATFORMS = [
  'slack',
  'teams',
  'telegram',
  'whatsapp',
  'discord',
  'email',
  'sms',
  'line',
  'viber',
  'google_chat',
  'mattermost',
  'rocketchat',
] as const;

export type Platform = (typeof PLATFORMS)[number];

export type AnnouncementStatus =
  'draft' | 'pending_approval' | 'scheduled' | 'sending' | 'sent' | 'failed' | 'cancelled';

export type DeliveryStatus = 'pending' | 'sent' | 'failed' | 'skipped';

export type OrgRole = 'org_owner' | 'org_admin';

export type SpaceRole = 'space_admin' | 'space_operator' | 'space_drafter' | 'space_viewer';

export type OrgPlan = 'trial' | 'seat';

export type ConnectionStatus = 'active' | 'pending' | 'pending_meta' | 'pending_10dlc' | 'disconnected';

export type ChannelEnv = 'live' | 'test';

export type ChannelHealthStatus = 'connected' | 'disconnected' | 'pending';

export type SpaceStatus = 'active' | 'archived';

export type NoiseThreshold = 'strict' | 'balanced' | 'permissive';

export type ShareMode = 'send_enabled' | 'view_only';
