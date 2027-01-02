import type { ViberDisconnect } from './disconnect-notice';
import { activeSpaceId, addingSpaceChoice, inActiveSpace } from './recent-spaces';
import { ALL_PAGE_SIZE, readAllPages } from './read-all-pages';
import { forgetSharedRequests, sharedRequest } from './shared-request';
import { threadOf, toConversation, type Conversation } from './conversation-row';

/**
 * Typed API client for the ChannelOps API.
 * All requests go to NEXT_PUBLIC_API_URL (defaults to localhost:3001 in dev).
 */

export const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

/** The API answers a failed input check with an object, not text: show its first reason, or a plain sentence. */
function errorMessage(error: unknown, status: number): string {
  if (typeof error === 'string') return error;
  const issues = (error as { issues?: { message?: unknown }[] } | undefined)?.issues;
  const reason = issues?.[0]?.message;
  if (typeof reason === 'string') return reason;
  return error ? 'Some details are not valid. Please check them and try again.' : `HTTP ${status}`;
}

/** The auth routes refuse a JSON request that has no body, so a body-less POST to them sends an empty object. */
function emptyAuthBody(path: string, init?: RequestInit): { body: string } | undefined {
  return init?.method === 'POST' && init.body === undefined && path.startsWith('/api/auth/')
    ? { body: '{}' }
    : undefined;
}

/** The server asks the sender to confirm before it sends: the same title went out lately, or more sends than usual today. */
export type SendConflict = {
  requiresConfirmation: true;
  conflictId?: string;
  volumeAnomaly?: boolean;
  currentDayCount?: number;
  dailyAverage?: number;
};

/** A failed API answer. `status` lets a caller tell a rate limit or an outage from a real "not signed in". */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class ApiConflict extends Error {
  constructor(readonly body: SendConflict) {
    super('Please confirm before sending.');
  }
}

function asConflict(status: number, body: Record<string, unknown>): ApiConflict | null {
  if (status !== 409 || body['requiresConfirmation'] !== true) return null;
  const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
  return new ApiConflict({
    requiresConfirmation: true,
    ...(typeof body['conflictId'] === 'string' ? { conflictId: body['conflictId'] } : {}),
    ...(body['volumeAnomaly'] === true ? { volumeAnomaly: true } : {}),
    ...(num(body['currentDayCount']) !== undefined ? { currentDayCount: num(body['currentDayCount'])! } : {}),
    ...(num(body['dailyAverage']) !== undefined ? { dailyAverage: num(body['dailyAverage'])! } : {}),
  });
}

type ErrorBody = { error?: unknown; message?: unknown; code?: unknown; requiresConfirmation?: unknown };

async function errorBody(res: Response): Promise<ErrorBody> {
  const parsed: unknown = await res.json().catch(() => ({ error: res.statusText }));
  return parsed && typeof parsed === 'object' ? (parsed as ErrorBody) : {};
}

export async function failed<T>(res: Response, path: string): Promise<T> {
  // Expired or invalid session — bounce to sign-in, except for auth routes
  // themselves (wrong password returns 401 and must not cause a redirect loop).
  if (res.status === 401 && !path.startsWith('/api/auth/') && typeof window !== 'undefined') {
    window.location.href = '/sign-in';
    // Return a never-resolving promise so callers don't see a stale error
    return new Promise(() => {}) as Promise<T>;
  }
  const body = await errorBody(res);
  const conflict = asConflict(res.status, body as Record<string, unknown>);
  if (conflict) throw conflict;
  if (res.status === 403 && body.code === 'two_factor_setup_required' && typeof window !== 'undefined') {
    if (window.location.pathname !== '/two-factor-setup') window.location.href = '/two-factor-setup';
    return new Promise(() => {}) as Promise<T>;
  }
  throw new ApiError(errorMessage(body.error ?? body.message, res.status), res.status);
}

async function send<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...emptyAuthBody(path, init),
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) return failed<T>(res, path);

  return res.json() as Promise<T>;
}

/** Every request that changes something clears the shared answers when it ends, so the next read starts fresh. */
export async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const changes = init?.method !== undefined && init.method.toUpperCase() !== 'GET';
  try {
    return await send<T>(path, init);
  } finally {
    if (changes) forgetSharedRequests();
  }
}

// ─── Auth ──────────────────────────────────────────────────────────────────

export const auth = {
  signUp: (firstName: string, lastName: string, email: string, password: string) =>
    req('/api/auth/sign-up/email', {
      method: 'POST',
      body: JSON.stringify({ firstName, lastName, email, password }),
    }),

  socialSignIn: (provider: string, callbackURL: string) =>
    req<{ url?: string }>('/api/auth/sign-in/social', {
      method: 'POST',
      body: JSON.stringify({ provider, callbackURL }),
    }),

  signIn: (email: string, password: string) =>
    req<{ twoFactorRedirect?: boolean }>('/api/auth/sign-in/email', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  signOut: () => req('/api/auth/sign-out', { method: 'POST' }),

  session: () =>
    sharedRequest('session', () =>
      req<{ user?: { id: string; name: string; email: string; twoFactorEnabled?: boolean } }>('/api/auth/get-session'),
    ),

  me: () =>
    sharedRequest('me', () =>
      req<{ orgRole: string | null; tourSeen?: boolean; spaceChosen?: boolean; twoFactorSetupRequired?: boolean }>(
        '/api/me',
      ),
    ),

  chooseSpace: (spaceId: string) =>
    req<{ ok: boolean }>('/api/me/space-choice', { method: 'POST', body: JSON.stringify({ spaceId }) }),

  markTourSeen: () => req<{ ok: boolean }>('/api/me/tour', { method: 'POST' }),
};

// ─── Announcements ─────────────────────────────────────────────────────────

export type Announcement = {
  id: string;
  mergeFields?: MergeFieldSources;
  viaConnections?: Record<string, string>;
  /** Whether the caller may send, cancel and correct in the announcement's space. Absent from older api builds. */
  canOperate?: boolean;
  canDraft?: boolean;
  campaign?: { id: string; name: string } | null;
  title: string;
  source: string;
  status: string;
  spaceId: string;
  createdAt: string;
  sendAt: string | null;
  deliveredCount?: number;
  targetedCount?: number;
  confirmedCount?: number;
  emailSubject?: string | null;
  emailDomainId?: string | null;
  emailDesignId?: string | null;
  emailDesign?: { signature: string } | null;
  attachmentUrls?: string[];
  attachments?: { url: string; name: string; mimeType: string; size: number; kind: string }[];
};

export type Variant = {
  id: string;
  announcementId: string;
  platform: string;
  payload: { title: string; text: string };
};

export type AnnouncementRecipients = {
  mode: 'all' | 'audiences' | 'channels';
  audienceIds: string[];
  channelIds: string[];
  count: number;
  fileProblem?: string | null;
  channels: {
    id: string;
    name: string;
    platform: string;
    workspaceName: string | null;
    audiences: { id: string; name: string }[];
  }[];
};

export type AnnouncementListOptions = {
  spaceId?: string | undefined;
  q?: string | undefined;
  status?: string | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
};

export function listQueryString(opts: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(opts))
    if (value !== undefined && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : '';
}

export type PageOptions = { limit?: number; cursor?: string | undefined };

export type MergeFieldSources = Record<
  string,
  { source: 'receiver_field' | 'receiver_name' | 'message_value' | 'as_written'; value?: string }
>;

export type FieldsReportData = {
  total: number;
  fields: {
    name: string;
    source: MergeFieldSources[string]['source'] | 'built_in' | null;
    fallback: string | null;
    missing: number;
    missingNames: string[];
  }[];
  samples: { label: string; values: Record<string, string | null> }[];
};

export const announcements = {
  list: (opts: AnnouncementListOptions = {}) =>
    req<{ announcements: Announcement[]; nextCursor: string | null; total?: number }>(
      `/api/announcements${listQueryString(opts)}`,
    ),

  get: (id: string) => req<{ announcement: Announcement }>(`/api/announcements/${id}`),
  linkStats: (id: string) =>
    req<{
      links: { id: string; originalUrl: string; clickCount: number; lastClickedAt: string | null }[];
    }>(`/api/announcements/${id}/link-stats`),
  delete: (id: string) => req<{ ok: boolean }>(`/api/announcements/${id}`, { method: 'DELETE' }),

  create: (body: {
    spaceId: string;
    title: string;
    source: string;
    campaignId?: string;
    sendAt?: string;
    emailSubject?: string;
    emailDomainId?: string;
    emailDesignId?: string;
    emailSignature?: string;
    attachmentUrls?: string[];
    attachments?: { url: string; voice?: boolean }[];
    viaConnections?: Record<string, string>;
    mergeFields?: MergeFieldSources;
  }) =>
    req<{ announcement: Announcement }>('/api/announcements', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  update: (
    id: string,
    body: {
      sendAt?: string | null;
      campaignId?: string | null;
      trackLinks?: boolean;
      localTimeSend?: boolean;
      title?: string;
      source?: string;
      emailSubject?: string | null;
      emailDomainId?: string | null;
      emailDesignId?: string | null;
      emailSignature?: string | null;
      attachmentUrls?: string[];
      attachments?: { url: string; voice?: boolean }[];
      audienceMode?: 'all' | 'audiences' | 'channels';
      audienceIds?: string[];
      channelIds?: string[];
      viaConnections?: Record<string, string>;
      mergeFields?: MergeFieldSources;
    },
  ) =>
    req<{ announcement: Announcement }>(`/api/announcements/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  format: (id: string) =>
    req<{ platforms: string[] }>(`/api/announcements/${id}/format`, {
      method: 'POST',
    }),

  variants: (id: string) => req<{ variants: Variant[] }>(`/api/announcements/${id}/variants`),

  improve: (id: string) =>
    req<{ platforms: { platform: string; text: string }[] }>(`/api/announcements/${id}/improve`, { method: 'POST' }),

  setPreviewText: (id: string, platform: string, text: string) =>
    req<{ ok: true }>(`/api/announcements/${id}/variants/${platform}`, {
      method: 'PUT',
      body: JSON.stringify({ text }),
    }),

  checkMessage: (id: string) =>
    req<{ suggestions?: { type: string; field: string; message: string }[]; checked?: boolean }>(
      `/api/ai/announcements/${id}/review`,
      {
        method: 'POST',
      },
    ),

  suggestedSendTime: (id: string) =>
    req<{ recommendedLabel?: string; confidence?: string; note?: string }>(
      `/api/ai/announcements/${id}/smart-schedule`,
    ),

  fields: (id: string) => req<FieldsReportData>(`/api/announcements/${id}/fields`),
  recipients: (id: string) => req<AnnouncementRecipients>(`/api/announcements/${id}/recipients`),

  test: (id: string) =>
    req<{ jobId: string }>(`/api/announcements/${id}/test`, {
      method: 'POST',
    }),

  submit: (
    id: string,
    opts?: { sendAt?: string; force?: boolean; forApproval?: boolean; confirm?: ('duplicate' | 'volume')[] },
  ) =>
    req<{ status: string }>(`/api/announcements/${id}/submit`, {
      method: 'POST',
      body: JSON.stringify(opts ?? {}),
    }),

  approve: (id: string, opts?: { force?: boolean }) =>
    req<{ status: string }>(`/api/announcements/${id}/approve`, {
      method: 'POST',
      ...(opts ? { body: JSON.stringify(opts), headers: { 'Content-Type': 'application/json' } } : {}),
    }),

  reject: (id: string, note?: string) =>
    req<{ status: string }>(`/api/announcements/${id}/reject`, {
      method: 'POST',
      ...(note ? { body: JSON.stringify({ note }), headers: { 'Content-Type': 'application/json' } } : {}),
    }),

  cancel: (id: string) =>
    req<{ status: string }>(`/api/announcements/${id}/cancel`, {
      method: 'POST',
    }),

  unschedule: (id: string) =>
    req<{ status: string }>(`/api/announcements/${id}/unschedule`, {
      method: 'POST',
    }),

  delivery: (id: string) => req<{ delivery: DeliveryRow[] }>(`/api/announcements/${id}/delivery`),

  acks: (id: string) => req<{ acks: AnnouncementAck[] }>(`/api/announcements/${id}/acks`),

  retryDelivery: (id: string, channelId: string) =>
    req<{ retried: boolean }>(`/api/announcements/${id}/deliveries/${channelId}/retry`, { method: 'POST' }),

  retrySmsFailedSends: (id: string) =>
    req<{ retried: number }>(`/api/announcements/${id}/retry-sms-failed`, { method: 'POST' }),
};

// ─── Channels ──────────────────────────────────────────────────────────────

export type Channel = {
  id: string;
  name: string;
  platform: string;
  env: string;
  externalId: string;
  workspaceName?: string | null;
  /** Discord: text, voice, announcement, stage, forum or media. Empty until the next sync. */
  kind?: string | null;
  isShared?: boolean;
  audiences?: { id: string; name: string }[];
  healthStatus?: 'connected' | 'disconnected';
  disconnectedAt?: string | null;
  lastCheckedAt?: string | null;
  score?: number;
  monitor?: boolean;
  sendOnly?: boolean;
  platformConnectionId?: string;
};

export type DeliveryRow = {
  id: string;
  announcementId: string;
  channelId: string;
  status: 'pending' | 'waiting' | 'sent' | 'failed' | 'permanently_failed' | 'skipped';
  canRetry?: boolean;
  sentAt: string | null;
  deliveredAt?: string | null;
  readAt?: string | null;
  messageId: string | null;
  error: string | null;
  attemptCount: number;
  channel: Channel;
};

export type AnnouncementAck = {
  id: string;
  partnerId: string | null;
  partnerName: string;
  status: 'pending' | 'acknowledged' | 'opted_out';
  acknowledgedAt: string | null;
  platform: string | null;
  /** People who pressed Confirm (Discord): how many, and the newest few by name. */
  confirmedCount?: number;
  confirmedBy?: Array<{ name: string; at: string }>;
};

export type TelegramChannelSummary = {
  id: string;
  name: string;
  env: string;
  healthStatus?: string;
  disconnectedAt?: string | null;
  isShared?: boolean;
};

export type ConnectedChannelsOptions = { cursor?: string | undefined; q?: string | undefined };

export type SlackPickerChannel = {
  id: string;
  name: string;
  is_member: boolean;
  is_private: boolean;
  is_ext_shared: boolean;
  added: boolean;
};

export type PickChannel = {
  id: string;
  name: string;
  platform: string;
  workspaceName?: string | null | undefined;
  audiences: { id: string; name: string }[];
};

export type PickPage = { channels: PickChannel[]; total: number; nextCursor: string | null };

export type ChannelSummary = {
  total: number;
  platforms: string[];
  audiences: { id: string; name: string; channelCount: number }[];
};

export type PickParams = { spaceId: string; q?: string; audienceId?: string; platform?: string; cursor?: string };

const query = (params: Record<string, string | undefined>) =>
  new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString();

export type ChannelListOptions = {
  spaceId?: string | undefined;
  q?: string | undefined;
  audienceId?: string | undefined;
  platform?: string | undefined;
  connectionId?: string | undefined;
  status?: string | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
};

export type PlatformHealth = { platform: string; total: number; disconnected: number };

export const channels = {
  pick: ({ spaceId, ...rest }: PickParams) =>
    req<PickPage>(`/api/channels/pick?${query({ spaceId, env: 'live', ...rest })}`),

  summary: (spaceId: string, env: 'live' | 'test' = 'live') =>
    req<ChannelSummary>(`/api/channels/summary?${query({ spaceId, env })}`),

  recent: (spaceId: string) =>
    req<{ channels: { id: string; name: string; platform: string }[] }>(
      `/api/channels/recent?${query({ spaceId, env: 'live' })}`,
    ),

  onePerAudience: (spaceId: string) =>
    req<{ channels: { id: string; name: string }[] }>(
      `/api/channels/one-per-audience?${query({ spaceId, env: 'live' })}`,
    ),

  list: (opts: ChannelListOptions = {}) =>
    req<{ channels: Channel[]; nextCursor: string | null; total?: number }>(`/api/channels${listQueryString(opts)}`),

  healthSummary: (spaceId?: string) =>
    req<{ platforms: PlatformHealth[] }>(`/api/channels/health-summary${listQueryString({ spaceId })}`),

  unplaced: () => req<{ channels: Channel[] }>('/api/channels/unplaced'),

  assign: (channelId: string, spaceId: string, audiences: string[] = []) =>
    req(`/api/channels/${channelId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ spaceId, audiences }),
    }),

  update: (
    channelId: string,
    body: {
      name?: string;
      env?: 'live' | 'test';
      monitor?: boolean;
      sendOnly?: boolean;
      noiseThreshold?: 'strict' | 'balanced' | 'permissive';
      partnerId?: string | null;
      audiences?: string[];
    },
  ) =>
    req<{ channel: Channel }>(`/api/channels/${channelId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  delete: (channelId: string) => req(`/api/channels/${channelId}`, { method: 'DELETE' }),

  setRepliesForPlatform: (body: { platform: string; spaceId: string; monitor: boolean }) =>
    req<{ changed: number; connectionIds: string[] }>('/api/channels/monitor', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  slackScopes: (connectionId: string) =>
    req<{ hasMonitoring: boolean }>(`/api/connectors/slack/connections/${connectionId}/scope-check`),

  slackReauthUrl: (connectionId: string) =>
    req<{ url?: string }>(`/api/connectors/slack/connections/${connectionId}/reauth?feature=monitoring`),
};

// ─── Audiences ─────────────────────────────────────────────────────────────

export type Audience = { id: string; name: string; channelCount: number };

export const audiences = {
  list: (opts: PageOptions & { spaceId?: string } = {}) =>
    req<{ audiences: Audience[]; nextCursor: string | null; total?: number }>(
      `/api/audiences${listQueryString({ ...opts, spaceId: opts.spaceId ?? addingSpaceChoice() ?? activeSpaceId() })}`,
    ),
  create: (name: string) =>
    req<{ audience: { id: string; name: string } }>('/api/audiences', {
      method: 'POST',
      body: JSON.stringify(inActiveSpace({ name })),
    }),
  setForChannel: (channelId: string, audienceIds: string[]) =>
    req<{ ok: boolean }>(`/api/channels/${channelId}/audiences`, {
      method: 'PUT',
      body: JSON.stringify(inActiveSpace({ audienceIds })),
    }),
};

// ─── Connectors ────────────────────────────────────────────────────────────

export type DiscordChannelKind = 'text' | 'announcement' | 'voice' | 'stage' | 'forum' | 'media';
export type DiscordPickerChannel = {
  id: string;
  name: string;
  kind: DiscordChannelKind;
  connected: boolean;
  leftOut: boolean;
  botCanPost: boolean;
};

export type DiscordOwnBotCheck = {
  bot: { id: string; name: string };
  servers: { id: string; name: string }[];
  installUrl: string;
  messageContentIntent: boolean | null;
};

export const connectors = {
  slack: {
    connections: () => req<{ connections: unknown[] }>('/api/connectors/slack/connections'),
    pickerPage: (connectionId: string, options: ConnectedChannelsOptions = {}) =>
      req<{ channels: SlackPickerChannel[]; nextCursor: string | null }>(
        `/api/connectors/slack/connections/${connectionId}/channels${listQueryString(options)}`,
      ),
    importChannels: (
      connectionId: string,
      body: { channelIds: string[]; audiences: string[]; env?: 'live' | 'test' },
    ) =>
      req<{ imported?: number; skipped?: number; refused?: Array<{ name: string; reason: string }> }>(
        `/api/connectors/slack/connections/${connectionId}/channels`,
        {
          method: 'POST',
          body: JSON.stringify(inActiveSpace(body)),
        },
      ),
    disconnect: (id: string) =>
      req<{ ok: boolean; tokenRevoked?: boolean; keptForOthers?: boolean }>(`/api/connectors/slack/connections/${id}`, {
        method: 'DELETE',
      }),
    sync: (connectionId: string) =>
      req(`/api/connectors/slack/connections/${connectionId}/sync`, {
        method: 'POST',
      }),
    removeChannel: (connectionId: string, channelId: string) =>
      req<{ removed: boolean; botLeft: boolean }>(
        `/api/connectors/slack/connections/${connectionId}/channels/${channelId}/remove`,
        { method: 'POST' },
      ),
  },
  telegram: {
    removeChannel: (channelId: string) =>
      req<{ removed: boolean; botLeft: boolean; groupShared: boolean }>(
        `/api/connectors/telegram/channels/${channelId}/remove`,
        {
          method: 'POST',
        },
      ),
    botInfo: () => req<{ botUsername: string; startgroupBase: string }>('/api/connectors/telegram/bot-info'),
    invite: (spaceId: string | undefined, audiences: string[], env: 'live' | 'test' = 'live', connectionId?: string) =>
      req<{ code: string; botUsername: string; startgroupLink: string; startchannelLink?: string }>(
        '/api/connectors/telegram/invite',
        {
          method: 'POST',
          body: JSON.stringify({
            spaceId: addingSpaceChoice() ?? spaceId ?? activeSpaceId(),
            audiences,
            env,
            ...(connectionId && { connectionId }),
          }),
        },
      ),
    pollPending: (code: string) =>
      req<{
        detected: boolean;
        expired: boolean;
        channel?: { id: string; name: string };
        sharedWithOthers?: boolean;
      }>(`/api/connectors/telegram/pending/${code}`),
    connections: () =>
      req<{
        connections: { id: string; name: string; channels: TelegramChannelSummary[]; channelCount: number }[];
      }>('/api/connectors/telegram/connections'),
    addChannel: (body: {
      chatId: string;
      chatName: string;
      env: 'live' | 'test';
      audiences: string[];
      connectionId?: string;
    }) =>
      req<{ channel: { id: string; name: string } }>('/api/connectors/telegram/channels', {
        method: 'POST',
        body: JSON.stringify(inActiveSpace(body)),
      }),
  },
  discord: {
    connections: () => req<{ connections: unknown[] }>('/api/connectors/discord/connections'),
    disconnect: (id: string) => req<{ ok: boolean }>(`/api/connectors/discord/connections/${id}`, { method: 'DELETE' }),
    ownBot: {
      check: (token: string) =>
        req<DiscordOwnBotCheck>('/api/connectors/discord/own-bot/check', {
          method: 'POST',
          body: JSON.stringify({ token }),
        }),
      connect: (token: string, guildId: string) =>
        req<{ connectionId: string }>('/api/connectors/discord/own-bot/connect', {
          method: 'POST',
          body: JSON.stringify(inActiveSpace({ token, guildId })),
        }),
    },
    channels: (connectionId: string) =>
      req<{ channels: DiscordPickerChannel[] }>(`/api/connectors/discord/connections/${connectionId}/channels`),
    sync: (connectionId: string, audiences: string[], env: 'live' | 'test' = 'live', channelIds?: string[]) =>
      req<{ imported: number; leftOut: number }>(`/api/connectors/discord/connections/${connectionId}/sync`, {
        method: 'POST',
        body: JSON.stringify(inActiveSpace({ audiences, env, ...(channelIds ? { channelIds } : {}) })),
      }),
  },
  email: {
    connections: () => req<{ connections: unknown[] }>('/api/connectors/email/connections'),
    connect: (body: { domain: string; fromName: string; fromEmail: string }) =>
      req<{ connectionId: string }>('/api/connectors/email/connect', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    dns: (connectionId: string) =>
      req<{ records: { type: string; name: string; value: string; purpose: string; verified: boolean }[] }>(
        `/api/connectors/email/connections/${connectionId}/dns`,
      ),
    verify: (connectionId: string) =>
      req<{ verified: boolean; message: string }>(`/api/connectors/email/connections/${connectionId}/verify`, {
        method: 'POST',
      }),
  },
  whatsapp: {
    connect: (body: {
      phoneNumberId: string;
      accessToken: string;
      phoneNumber: string;
      wabaId?: string;
      appSecret?: string;
      audiences: string[];
      env?: 'live' | 'test';
    }) =>
      req<{ connectionId: string; channelId: string }>('/api/connectors/whatsapp/connect', {
        method: 'POST',
        body: JSON.stringify(inActiveSpace(body)),
      }),
    connections: () => req<{ connections: unknown[] }>('/api/connectors/whatsapp/connections'),
  },
  mattermost: {
    connect: (body: {
      serverUrl: string;
      botToken: string;
      channelId: string;
      channelName: string;
      audiences: string[];
      env?: 'live' | 'test';
    }) =>
      req<{ connectionId: string; webhookSecret: string; webhookCallbackUrl?: string }>(
        '/api/connectors/mattermost/connect',
        {
          method: 'POST',
          body: JSON.stringify(inActiveSpace(body)),
        },
      ),
    connections: () => req<{ connections: unknown[] }>('/api/connectors/mattermost/connections'),
    disconnect: (id: string) =>
      req<{ ok: boolean }>(`/api/connectors/mattermost/connections/${id}`, { method: 'DELETE' }),
    newSecret: (id: string) =>
      req<{ webhookSecret: string; webhookCallbackUrl?: string }>(
        `/api/connectors/mattermost/connections/${id}/webhook-secret`,
        { method: 'POST' },
      ),
  },
  rocketchat: {
    connect: (body: {
      serverUrl: string;
      botToken: string;
      userId: string;
      channelId: string;
      channelName: string;
      audiences: string[];
      env?: 'live' | 'test';
    }) =>
      req<{ connectionId: string; webhookSecret: string; webhookCallbackUrl?: string }>(
        '/api/connectors/rocketchat/connect',
        {
          method: 'POST',
          body: JSON.stringify(inActiveSpace(body)),
        },
      ),
    connections: () => req<{ connections: unknown[] }>('/api/connectors/rocketchat/connections'),
    disconnect: (id: string) =>
      req<{ ok: boolean }>(`/api/connectors/rocketchat/connections/${id}`, { method: 'DELETE' }),
    newSecret: (id: string) =>
      req<{ webhookSecret: string; webhookCallbackUrl?: string }>(
        `/api/connectors/rocketchat/connections/${id}/webhook-secret`,
        { method: 'POST' },
      ),
  },
  teams: {
    connect: (body: { webhookUrl: string; channelName: string; audiences: string[]; env?: 'live' | 'test' }) =>
      req<{ connectionId: string }>('/api/connectors/teams/connect', {
        method: 'POST',
        body: JSON.stringify(inActiveSpace(body)),
      }),
    connections: () => req<{ connections: unknown[] }>('/api/connectors/teams/connections'),
    disconnect: (id: string) => req<{ ok: boolean }>(`/api/connectors/teams/connections/${id}`, { method: 'DELETE' }),
  },
  google_chat: {
    connect: (body: { webhookUrl: string; spaceName: string; audiences: string[]; env?: 'live' | 'test' }) =>
      req<{ connectionId: string }>('/api/connectors/google-chat/connect', {
        method: 'POST',
        body: JSON.stringify(inActiveSpace(body)),
      }),
    connections: () => req<{ connections: unknown[] }>('/api/connectors/google-chat/connections'),
    disconnect: (id: string) =>
      req<{ ok: boolean }>(`/api/connectors/google-chat/connections/${id}`, { method: 'DELETE' }),
  },
  line: {
    connect: (body: {
      channelAccessToken: string;
      channelName: string;
      chatId: string;
      audiences: string[];
      env?: 'live' | 'test';
    }) =>
      req<{ connectionId: string }>('/api/connectors/line/connect', {
        method: 'POST',
        body: JSON.stringify(inActiveSpace(body)),
      }),
    connections: () => req<{ connections: unknown[] }>('/api/connectors/line/connections'),
    disconnect: (id: string) => req<{ ok: boolean }>(`/api/connectors/line/connections/${id}`, { method: 'DELETE' }),
  },
  viber: {
    connect: (body: { botToken: string; botName: string }) =>
      req<{ connectionId: string }>('/api/connectors/viber/connect', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    connections: () => req<{ connections: unknown[] }>('/api/connectors/viber/connections'),
    disconnect: (id: string) => req<ViberDisconnect>(`/api/connectors/viber/connections/${id}`, { method: 'DELETE' }),
  },
};

// ─── Conversations ─────────────────────────────────────────────────────────

export type { Conversation };

export type ConversationListOptions = {
  status?: string | undefined;
  type?: string | undefined;
  held?: string | undefined;
  spaceId?: string | undefined;
  cursor?: string | undefined;
  limit?: number | undefined;
};

export type EmailReplyFile = {
  id: string;
  filename: string;
  size: number;
  contentType: string;
  state: 'ready' | 'virus' | 'not_kept';
};

export type EmailReply = {
  subject: string;
  earlierMessages: string;
  automatic: boolean;
  fromOtherAddress: boolean;
  senderUnverified: boolean;
  attachments: EmailReplyFile[];
};

export const conversations = {
  list: (params: ConversationListOptions = {}) =>
    req<{ conversations: Record<string, unknown>[]; nextCursor: string | null; total?: number }>(
      `/api/conversations${listQueryString(params)}`,
    ).then((r) => ({ ...r, conversations: r.conversations.map((row) => toConversation(row)) })),
  get: (id: string) =>
    req<{ conversation: Record<string, unknown>; emailReply?: EmailReply | null }>(`/api/conversations/${id}`).then(
      (r) => ({
        conversation: { ...toConversation(r.conversation), messages: threadOf(r.conversation) },
        emailReply: r.emailReply ?? null,
      }),
    ),
  update: (
    id: string,
    body: { status?: Conversation['status']; assigneeId?: string | null; priority?: Conversation['priority'] },
    base: Conversation,
  ) =>
    req<{ conversation: Record<string, unknown> }>(`/api/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }).then((r) => ({ conversation: toConversation(r.conversation, base) })),
  reply: (id: string, message: string) =>
    req<{ ok: boolean }>(`/api/conversations/${id}/reply`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),
  reclassify: (id: string, classification: string, reason?: string) =>
    req<{ conversation: Record<string, unknown> }>(`/api/conversations/${id}/reclassify`, {
      method: 'POST',
      body: JSON.stringify({ classification, reason }),
    }),
  addInternalNote: (id: string, note: string) =>
    req<{ conversation: Record<string, unknown>; note: unknown }>(`/api/conversations/${id}/internal-note`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
};

// ─── Partners ──────────────────────────────────────────────────────────────

export type Partner = {
  id: string;
  spaceId: string;
  name: string;
  description: string | null;
  contactName: string | null;
  contactEmail: string | null;
  website: string | null;
  tags: string[];
  channelCount: number;
  engagementStatus: 'active' | 'at_risk' | 'inactive';
  lastContactedAt: string | null;
  createdAt: string;
};

export type PartnerChannel = {
  id: string;
  name: string;
  platform: string;
  env: string;
  healthStatus?: string | undefined;
  disconnectedAt?: string | null | undefined;
};

export type PartnerDetail = Partner & { channels: PartnerChannel[] };

export type PartnerListOptions = {
  spaceId: string;
  q?: string | undefined;
  engagement?: 'active' | 'at_risk' | 'inactive' | undefined;
  cursor?: string | undefined;
  limit?: number | undefined;
};

export const partners = {
  list: (opts: PartnerListOptions) =>
    req<{ partners: Partner[]; nextCursor: string | null; total?: number }>(`/api/partners${listQueryString(opts)}`),
  get: (id: string) => req<{ partner: PartnerDetail }>(`/api/partners/${id}`),
  create: (body: {
    spaceId: string;
    name: string;
    description?: string;
    contactName?: string;
    contactEmail?: string;
    website?: string;
    tags?: string[];
  }) =>
    req<{ partner: Partner }>('/api/partners', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (
    id: string,
    body: Partial<{
      name: string;
      description: string;
      contactName: string;
      contactEmail: string;
      website: string;
      tags: string[];
    }>,
  ) =>
    req<{ partner: Partner }>(`/api/partners/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  tags: (spaceId: string) => req<{ tags: { tag: string; count: number }[] }>(`/api/partners/tags?spaceId=${spaceId}`),
  linkableChannels: (id: string, opts: { q?: string | undefined; cursor?: string | undefined } = {}) =>
    req<{ channels: { id: string; name: string; platform: string }[]; nextCursor: string | null }>(
      `/api/partners/${id}/linkable-channels${listQueryString({ q: opts.q, cursor: opts.cursor, limit: 20 })}`,
    ),
  delete: (id: string) => req(`/api/partners/${id}`, { method: 'DELETE' }),
  remove: (id: string, sendFarewell: boolean) =>
    req<{ ok: boolean; farewellSent: boolean; channelsDeactivated: number }>(`/api/partners/${id}/remove`, {
      method: 'POST',
      body: JSON.stringify({ sendFarewell }),
    }),
};

// ─── Spaces ────────────────────────────────────────────────────────────────

export type Space = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  approvalMode: boolean;
  openToJoin: boolean;
  createdAt: string;
  emailDomainId: string | null;
  emailFromAddress: string;
  emailFromName: string;
  /** The caller's role in this Space; null when they are not a member. */
  myRole?: string | null;
};

export type SpacePerson = { name: string; role: string };

export type JoinRequestSummary = { id: string; status: string; lastNotifiedAt: string };

export type JoinRequest = {
  id: string;
  spaceId: string;
  spaceName?: string;
  userId: string;
  name?: string;
  createdAt: string;
};

export type DirectorySpace = Space & {
  isMember: boolean;
  memberCount: number;
  admins: string[];
  myRequest: JoinRequestSummary | null;
  addedByName: string | null;
};

export type SpaceRole = 'space_admin' | 'space_operator' | 'space_drafter' | 'space_viewer';

export type SpaceMember = {
  userId: string;
  role: string;
  addedAt: string | null;
  name: string;
  email: string;
};

export type SpaceCandidate = { id: string; name: string; email: string };

export const spaces = {
  listPage: (opts: PageOptions = {}) =>
    req<{ spaces: Space[]; activeSpaceCount?: number; nextCursor: string | null; total?: number }>(
      `/api/spaces${listQueryString(opts)}`,
    ),
  list: () =>
    readAllPages(
      (cursor) => spaces.listPage({ limit: ALL_PAGE_SIZE, cursor }),
      (page) => page.spaces,
    ).then(({ items, first }) => ({
      spaces: items,
      ...(first.activeSpaceCount !== undefined && { activeSpaceCount: first.activeSpaceCount }),
    })),
  get: (id: string) => req<{ space: Space }>(`/api/spaces/${id}`),
  create: (body: { name: string; description?: string }) =>
    req<{ space: Space }>('/api/spaces', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (
    id: string,
    body: {
      name?: string;
      description?: string | null;
      approvalMode?: boolean;
      openToJoin?: boolean;
      status?: 'active' | 'archived';
    },
  ) =>
    req<{ space: Space }>(`/api/spaces/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  archive: (id: string) => req<{ space: Space }>(`/api/spaces/${id}/archive`, { method: 'POST' }),
  unarchive: (id: string) => req<{ space: Space }>(`/api/spaces/${id}/unarchive`, { method: 'POST' }),
  crossSpaceSend: (body: { announcementId: string; sendAt?: string }) =>
    req<{ spaces: Space[]; announcements: unknown[] }>('/api/spaces/cross-space-send', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  patchEmailSender: (
    spaceId: string,
    body: { emailDomainId?: string | null; emailFromAddress?: string; emailFromName?: string },
  ) =>
    req<{ space: Space }>(`/api/spaces/${spaceId}/email-sender`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  directoryPage: (opts: PageOptions = {}) =>
    req<{ spaces: DirectorySpace[]; nextCursor: string | null; total?: number }>(
      `/api/spaces/directory${listQueryString(opts)}`,
    ),
  directory: () =>
    readAllPages(
      (cursor) => spaces.directoryPage({ limit: ALL_PAGE_SIZE, cursor }),
      (page) => page.spaces,
    ).then(({ items }) => ({ spaces: items })),
  people: (id: string) => req<{ people: SpacePerson[] }>(`/api/spaces/${id}/people`),
  askToJoin: (id: string) =>
    req<{ request: JoinRequestSummary }>(`/api/spaces/${id}/join-requests`, { method: 'POST' }),
  withdrawRequest: (id: string) => req<{ ok: boolean }>(`/api/spaces/${id}/join-requests/mine`, { method: 'DELETE' }),
  joinRequests: (id: string) => req<{ requests: JoinRequest[] }>(`/api/spaces/${id}/join-requests`),
  allJoinRequests: () =>
    sharedRequest('join-requests', () => req<{ requests: JoinRequest[]; count: number }>('/api/spaces/join-requests')),
  decideRequest: (id: string, requestId: string, approve: boolean, role?: SpaceRole) =>
    req<{ ok: boolean }>(`/api/spaces/${id}/join-requests/${requestId}/${approve ? 'approve' : 'decline'}`, {
      method: 'POST',
      body: JSON.stringify(approve && role ? { role } : {}),
    }),
  join: (id: string) => req<{ ok: boolean }>(`/api/spaces/${id}/join`, { method: 'POST' }),
  leave: (id: string) => req<{ ok: boolean }>(`/api/spaces/${id}/leave`, { method: 'POST' }),
  membersPage: (id: string, opts: PageOptions = {}) =>
    req<{ members: SpaceMember[]; nextCursor: string | null; total?: number }>(
      `/api/spaces/${id}/members${listQueryString(opts)}`,
    ),
  members: (id: string) =>
    readAllPages(
      (cursor) => spaces.membersPage(id, { limit: ALL_PAGE_SIZE, cursor }),
      (page) => page.members,
    ).then(({ items }) => ({ members: items })),
  memberCandidatesPage: (id: string, opts: PageOptions = {}) =>
    req<{ users: SpaceCandidate[]; nextCursor: string | null; total?: number }>(
      `/api/spaces/${id}/member-candidates${listQueryString(opts)}`,
    ),
  memberCandidates: (id: string) =>
    readAllPages(
      (cursor) => spaces.memberCandidatesPage(id, { limit: ALL_PAGE_SIZE, cursor }),
      (page) => page.users,
    ).then(({ items }) => ({ users: items })),
  addMember: (id: string, body: { userId: string; role: SpaceRole }) =>
    req<unknown>(`/api/spaces/${id}/members`, { method: 'POST', body: JSON.stringify(body) }),
  setMemberRole: (id: string, userId: string, role: SpaceRole) =>
    req<unknown>(`/api/spaces/${id}/members/${userId}`, { method: 'PATCH', body: JSON.stringify({ role }) }),
  removeMember: (id: string, userId: string) =>
    req<unknown>(`/api/spaces/${id}/members/${userId}`, { method: 'DELETE' }),
};

// ─── Reminders ─────────────────────────────────────────────────────────────

export type ReminderConfig = {
  id: string;
  spaceId: string;
  title: string;
  message: string;
  status: 'active' | 'paused' | 'ended';
  intervalHours: number;
  deadlineAt: string | null;
  maxSends: number;
  timeZone: string;
  attachmentUrls: string[];
  announcementId: string | null;
  viaConnections?: Record<string, string>;
  createdAt: string;
};

export type ReminderTarget = {
  id: string;
  reminderId: string;
  channelId: string;
  status: 'pending' | 'acknowledged' | 'opted_out';
  sendCount: number;
  lastSentAt: string | null;
  acknowledgedAt: string | null;
  channel: Channel;
};

export type ReminderListOptions = {
  spaceId?: string | undefined;
  q?: string | undefined;
  status?: string | undefined;
  cursor?: string | undefined;
  limit?: number | undefined;
};

export const reminders = {
  list: (opts: ReminderListOptions = {}) =>
    req<{ reminders: ReminderConfig[]; nextCursor: string | null; total?: number }>(
      `/api/reminders${listQueryString(opts)}`,
    ),
  get: (id: string) => req<{ reminder: ReminderConfig; targets: ReminderTarget[] }>(`/api/reminders/${id}`),
  create: (body: {
    spaceId: string;
    title: string;
    message: string;
    intervalHours?: number;
    deadlineAt?: string;
    maxSends?: number;
    timeZone?: string;
    attachmentUrls?: string[];
    announcementId?: string;
    channelIds?: string[];
    audienceIds?: string[];
    viaConnections?: Record<string, string>;
  }) =>
    req<{ reminder: ReminderConfig }>('/api/reminders', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (
    id: string,
    body: {
      title?: string;
      message?: string;
      intervalHours?: number;
      deadlineAt?: string | null;
      maxSends?: number;
      timeZone?: string;
      attachmentUrls?: string[];
      channelIds?: string[];
      audienceIds?: string[];
      viaConnections?: Record<string, string>;
    },
  ) => req<{ reminder: ReminderConfig }>(`/api/reminders/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  pause: (id: string) => req(`/api/reminders/${id}/pause`, { method: 'POST' }),
  resume: (id: string) => req(`/api/reminders/${id}/resume`, { method: 'POST' }),
  end: (id: string) => req(`/api/reminders/${id}/end`, { method: 'POST' }),
};

// ─── Team ──────────────────────────────────────────────────────────────────

export type OrgMember = {
  id: string;
  name: string;
  email: string;
  orgRole: string | null;
  createdAt: string;
};

export type PendingInvite = {
  id: string;
  email: string;
  orgRole: string | null;
  invitedBy: string;
  expiresAt: string;
  createdAt: string;
};

export type InviteDetails = {
  invite: { id: string; email: string; orgRole: string | null; expiresAt: string };
  org: { name: string };
  inviter: { name: string };
  spaces: Array<{ spaceId: string; name: string; role: string }>;
};

export const team = {
  resetTwoFactor: (userId: string) =>
    req<{ ok: boolean }>(`/api/team/members/${userId}/two-factor/reset`, { method: 'POST' }),

  membersPage: (opts: PageOptions = {}) =>
    req<{ members: OrgMember[]; nextCursor: string | null; total?: number }>(`/api/team${listQueryString(opts)}`),

  members: () =>
    readAllPages(
      (cursor) => team.membersPage({ limit: ALL_PAGE_SIZE, cursor }),
      (page) => page.members,
    ).then(({ items }) => ({ members: items })),

  invitesPage: (opts: PageOptions = {}) =>
    req<{ invites: PendingInvite[]; nextCursor: string | null; total?: number }>(
      `/api/team/invites${listQueryString(opts)}`,
    ),

  invites: () =>
    readAllPages(
      (cursor) => team.invitesPage({ limit: ALL_PAGE_SIZE, cursor }),
      (page) => page.invites,
    ).then(({ items }) => ({ invites: items })),

  invite: (body: { email: string; orgRole?: 'org_admin' | null; spaces: Array<{ spaceId: string; role: string }> }) =>
    req<{ invite: PendingInvite }>('/api/team/invite', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  revokeInvite: (id: string) => req<{ ok: boolean }>(`/api/team/invites/${id}`, { method: 'DELETE' }),

  resendInvite: (id: string) => req<{ ok: boolean }>(`/api/team/invites/${id}/resend`, { method: 'POST' }),

  transferOwnership: (newOwnerId: string) =>
    req<{ ok: boolean }>('/api/team/transfer-ownership', {
      method: 'POST',
      body: JSON.stringify({ newOwnerId }),
    }),
};

export const onboarding = {
  status: (spaceId?: string) =>
    sharedRequest(`onboarding:${spaceId ?? ''}`, () =>
      req<{
        channelConnected: boolean;
        hasChannels?: boolean;
        testSent: boolean;
        teammateInvited: boolean;
        complete: boolean;
      }>(`/api/onboarding/status${spaceId ? `?spaceId=${spaceId}` : ''}`),
    ),
};

export const invites = {
  get: (token: string) => req<InviteDetails>(`/api/invite/${token}`),

  accept: (token: string, body: { firstName: string; lastName: string; password: string }) =>
    req<{ ok: boolean }>(`/api/invite/${token}/accept`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};

// ─── Security ──────────────────────────────────────────────────────────────

export type SsoConfig = {
  id: string;
  provider: string;
  idpEntityId: string | null;
  idpMetadataUrl: string | null;
  idpSsoUrl: string | null;
  emailDomain: string | null;
  emailDomainVerified: boolean;
  domainVerification: SsoDomainVerification | null;
  hasIdpMetadataXml: boolean;
  hasIdpCertificate: boolean;
  certificateExpiresAt: string | null;
  testedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

/** The DNS record that proves the organisation owns the email domain it uses for SSO sign-in. */
export type SsoDomainVerification = { domain: string; host: string; value: string; verified: boolean };

export type ScimToken = {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export const twoFactor = {
  enable: (password: string) =>
    req<{ totpURI: string; backupCodes: string[] }>('/api/auth/two-factor/enable', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  verify: (code: string) =>
    req<{ status?: boolean }>('/api/auth/two-factor/verify-totp', { method: 'POST', body: JSON.stringify({ code }) }),

  disable: (password: string) =>
    req<{ status?: boolean }>('/api/auth/two-factor/disable', { method: 'POST', body: JSON.stringify({ password }) }),
};

export const security = {
  getMfaEnforcement: () => req<{ mfaRequired: boolean; ssoOnly: boolean }>('/api/security/mfa-enforcement'),

  setMfaEnforcement: (mfaRequired: boolean) =>
    req<{ mfaRequired: boolean }>('/api/security/mfa-enforcement', {
      method: 'PATCH',
      body: JSON.stringify({ mfaRequired }),
    }),

  getSso: () =>
    req<{ config: SsoConfig | null; serviceProvider: { replyUrl: string; identifier: string } }>('/api/security/sso'),

  testSso: () => req<{ url: string }>('/api/security/sso/test', { method: 'POST' }),

  getSpMetadata: () => fetch(`${BASE}/api/security/sso/sp-metadata`, { credentials: 'include' }).then((r) => r.text()),

  saveSso: (body: {
    idpMetadataUrl?: string;
    idpMetadataXml?: string;
    idpEntityId?: string;
    idpSsoUrl?: string;
    idpCertificate?: string;
    emailDomain?: string;
  }) =>
    req<{ ok: boolean; ssoOnlyTurnedOff?: boolean; domainVerification?: SsoDomainVerification }>('/api/security/sso', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  verifySsoDomain: () =>
    req<SsoDomainVerification & { message: string }>('/api/security/sso/verify-domain', { method: 'POST' }),

  deleteSso: () => req<{ ok: boolean }>('/api/security/sso', { method: 'DELETE' }),

  setSsoOnly: (ssoOnly: boolean) =>
    req<{ ssoOnly: boolean }>('/api/security/sso/sso-only', {
      method: 'PATCH',
      body: JSON.stringify({ ssoOnly }),
    }),

  generateBackupCodes: () => req<{ codes: string[] }>('/api/security/backup-codes/generate', { method: 'POST' }),

  viewBackupCodes: () => req<{ codes: string[] }>('/api/security/backup-codes/view'),

  listScimTokens: () => req<{ tokens: ScimToken[] }>('/api/security/scim/tokens'),

  createScimToken: (name: string) =>
    req<{ token: ScimToken & { rawToken: string } }>('/api/security/scim/tokens', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),

  deleteScimToken: (id: string) => req<{ ok: boolean }>(`/api/security/scim/tokens/${id}`, { method: 'DELETE' }),
};

// ─── Agent Triggers ────────────────────────────────────────────────────────

export type AgentTrigger = {
  id: string;
  orgId: string;
  name: string;
  source: string;
  spaceId: string;
  webhookUrl: string;
  webhookSecret: string;
  autoApprove: boolean;
  lastFiredAt: string | null;
  createdAt: string;
};

export const agentTriggers = {
  list: () => req<{ triggers: AgentTrigger[] }>('/api/agent-triggers'),
  create: (body: { name: string; source: string; spaceId: string; autoApprove: boolean; targetChannels?: string[] }) =>
    req<{ trigger: AgentTrigger; webhookUrl: string }>('/api/agent-triggers', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (id: string, body: { name?: string; autoApprove?: boolean }) =>
    req<{ trigger: AgentTrigger }>(`/api/agent-triggers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  delete: (id: string) => req(`/api/agent-triggers/${id}`, { method: 'DELETE' }),
  test: (id: string) => req<{ ok: boolean; message: string }>(`/api/agent-triggers/${id}/test`, { method: 'POST' }),
};

// ─── Outbound Webhooks ─────────────────────────────────────────────────────

export type OutboundWebhook = {
  id: string;
  spaceId: string;
  name: string;
  url: string;
  events: string[];
  secret: string;
  lastTriggeredAt: string | null;
  createdAt: string;
};

export const outboundWebhooks = {
  list: (spaceId?: string) =>
    req<{ webhooks: OutboundWebhook[]; nextCursor: string | null }>(
      `/api/webhooks${spaceId ? `?spaceId=${spaceId}` : ''}`,
    ),
  create: (body: { spaceId?: string; name: string; url: string; events: string[]; secret?: string }) =>
    req<{ webhook: OutboundWebhook }>('/api/webhooks', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  delete: (id: string) => req(`/api/webhooks/${id}`, { method: 'DELETE' }),
  test: (id: string) => req<{ ok: boolean; message: string }>(`/api/webhooks/${id}/test`, { method: 'POST' }),
};

// ─── Suppression ───────────────────────────────────────────────────────────

export type BlockItem = {
  id: string;
  orgId: string;
  identifier: string;
  platform: string | null;
  reason: string | null;
  createdAt: string;
};

export const suppression = {
  list: (
    opts: { q?: string | undefined; reason?: string | undefined; cursor?: string | undefined; limit?: number } = {},
  ) =>
    req<{ items: BlockItem[]; nextCursor: string | null; total?: number }>(`/api/suppression${listQueryString(opts)}`),
  add: (body: { identifier: string; platform?: string; reason?: string }) =>
    req<{ item: BlockItem }>('/api/suppression', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  remove: (id: string) => req(`/api/suppression/${id}`, { method: 'DELETE' }),
};

// ─── Audit Log ─────────────────────────────────────────────────────────────

export type AuditEntry = {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: unknown;
  createdAt: string;
  actorId: string;
  spaceId: string | null;
  actorName: string | null;
  actorEmail: string | null;
};

export const audit = {
  list: (params: {
    from?: string;
    to?: string;
    search?: string;
    limit?: number;
    cursor?: string | undefined;
    spaceId?: string | undefined;
  }) =>
    req<{ entries: AuditEntry[]; limit: number; offset: number; nextCursor: string | null }>(
      `/api/audit${listQueryString(params)}`,
    ),
};

// ─── Stats ─────────────────────────────────────────────────────────────────

export type DashboardStats = {
  announcementsSent: number;
  channelsConnected: number;
  activeReminders: number;
  /** Set while the trial clock waits for a WhatsApp or SMS approval. */
  trialPause: { reason: string; daysLeft: number | null } | null;
};

export const stats = {
  dashboard: (spaceId?: string) => req<DashboardStats>(`/api/stats${spaceId ? `?spaceId=${spaceId}` : ''}`),
};

// ─── Labels ────────────────────────────────────────────────────────────────

export type Label = { id: string; name: string; color: string | null; createdAt: string };

export const labels = {
  list: (opts: PageOptions = {}) =>
    req<{ labels: Label[]; nextCursor: string | null; total?: number }>(`/api/labels${listQueryString(opts)}`),
  create: (name: string, color?: string) =>
    req<{ label: Label }>('/api/labels', {
      method: 'POST',
      body: JSON.stringify({ name, color }),
    }),
  update: (id: string, body: { name?: string; color?: string }) =>
    req<{ label: Label }>(`/api/labels/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  delete: (id: string) => req<{ deleted: boolean }>(`/api/labels/${id}`, { method: 'DELETE' }),
};

// ─── Routing Rules ─────────────────────────────────────────────────────────

export type RoutingRule = {
  id: string;
  name: string;
  conditions: Array<{ field: string; operator: string; value: unknown }>;
  destinations: Array<Record<string, unknown>>;
  sortOrder: number;
  enabled: boolean;
  createdAt: string;
};

export const routingRules = {
  list: () => req<{ routingRules: RoutingRule[] }>('/api/routing-rules'),
  create: (body: Partial<RoutingRule> & { name: string; destinations: RoutingRule['destinations'] }) =>
    req<{ routingRule: RoutingRule }>('/api/routing-rules', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (id: string, body: Partial<RoutingRule>) =>
    req<{ routingRule: RoutingRule }>(`/api/routing-rules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  delete: (id: string) => req<{ deleted: boolean }>(`/api/routing-rules/${id}`, { method: 'DELETE' }),
  applyDefaults: () => req<{ created: number }>('/api/routing-rules/apply-defaults', { method: 'POST' }),
};

// ─── Notification Preferences ──────────────────────────────────────────────

export const notificationPreferences = {
  get: () =>
    req<{ preferences: { emailOn: string[]; slackOn: string[] }; validEvents: string[] }>(
      '/api/notification-preferences',
    ),
  update: (body: { emailOn?: string[]; slackOn?: string[] }) =>
    req<{ preferences: { emailOn: string[]; slackOn: string[] } }>('/api/notification-preferences', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
};

// ─── Endpoint Monitors ─────────────────────────────────────────────────────

export type EndpointMonitor = {
  id: string;
  name: string;
  url: string;
  method: 'GET' | 'HEAD' | 'POST';
  intervalSeconds: number;
  timeoutMs: number;
  expectedStatus: number;
  status: 'up' | 'down' | 'paused' | 'pending';
  lastCheckedAt: string | null;
  lastStatusCode: number | null;
  lastResponseMs: number | null;
  alertContacts: string[];
  alertOnRecovery: boolean;
  failThreshold: number;
  createdAt: string;
};

export type MonitorResult = {
  id: string;
  monitorId: string;
  status: 'up' | 'down';
  statusCode: number | null;
  responseMs: number | null;
  errorMessage: string | null;
  checkedAt: string;
};

export const endpointMonitors = {
  list: (spaceId?: string) =>
    req<{ monitors: EndpointMonitor[] }>(`/api/endpoint-monitors${spaceId ? `?spaceId=${spaceId}` : ''}`),
  get: (id: string) => req<{ monitor: EndpointMonitor; results: MonitorResult[] }>(`/api/endpoint-monitors/${id}`),
  create: (body: {
    name: string;
    url: string;
    method?: 'GET' | 'HEAD' | 'POST';
    intervalSeconds?: number;
    timeoutMs?: number;
    expectedStatus?: number;
    headers?: Record<string, string>;
    body?: string;
    alertContacts?: string[];
    alertOnRecovery?: boolean;
    failThreshold?: number;
  }) =>
    req<{ monitor: EndpointMonitor }>('/api/endpoint-monitors', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (
    id: string,
    body: Partial<{
      name: string;
      url: string;
      method: 'GET' | 'HEAD' | 'POST';
      intervalSeconds: number;
      timeoutMs: number;
      expectedStatus: number;
      headers: Record<string, string>;
      body: string;
      alertContacts: string[];
      alertOnRecovery: boolean;
      failThreshold: number;
    }>,
  ) =>
    req<{ monitor: EndpointMonitor }>(`/api/endpoint-monitors/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  delete: (id: string) => req(`/api/endpoint-monitors/${id}`, { method: 'DELETE' }),
  pause: (id: string) => req<{ monitor: EndpointMonitor }>(`/api/endpoint-monitors/${id}/pause`, { method: 'POST' }),
  resume: (id: string) => req<{ monitor: EndpointMonitor }>(`/api/endpoint-monitors/${id}/resume`, { method: 'POST' }),
  history: (id: string, params?: { from?: string; to?: string }) => {
    const qs = params
      ? '?' +
        new URLSearchParams(
          Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][]),
        ).toString()
      : '';
    return req<{ results: MonitorResult[]; uptime: number; p95Ms: number | null }>(
      `/api/endpoint-monitors/${id}/history${qs}`,
    );
  },
  incidents: (id: string) =>
    req<{ incidents: Array<{ id: string; startedAt: string; resolvedAt: string | null; duration: number | null }> }>(
      `/api/endpoint-monitors/${id}/incidents`,
    ),
  addMaintenanceWindow: (id: string, body: { label?: string; startsAt: string; endsAt: string }) =>
    req<{ window: { id: string; label: string | null; startsAt: string; endsAt: string } }>(
      `/api/endpoint-monitors/${id}/maintenance`,
      { method: 'POST', body: JSON.stringify(body) },
    ),
  deleteMaintenanceWindow: (id: string, windowId: string) =>
    req(`/api/endpoint-monitors/${id}/maintenance/${windowId}`, { method: 'DELETE' }),
  test: (id: string) =>
    req<{ status: 'up' | 'down'; statusCode: number | null; responseMs: number | null; errorMessage: string | null }>(
      `/api/endpoint-monitors/${id}/test`,
      { method: 'POST' },
    ),
};

// ─── Branding ──────────────────────────────────────────────────────────────

export type OrgBranding = {
  displayName: string | null;
  logoUrl: string | null;
  emailFromName: string | null;
  emailDomain: string | null;
  emailDomainVerified: boolean;
  customDomain: string | null;
  plan?: string | null;
  slackNeedsReconnect?: boolean;
};

export type DnsRecord = {
  record: string;
  name: string;
  type: string;
  value: string;
  ttl: string;
  status: string;
  priority?: number;
};

export type CnameDnsRecord = {
  type: string;
  host: string;
  value: string;
  ttl: number;
  purpose: string;
};

export const branding = {
  get: () => req<{ branding: OrgBranding }>('/api/branding'),

  uploadLogo: async (file: File): Promise<{ logoUrl: string }> => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${BASE}/api/branding/logo`, { method: 'POST', credentials: 'include', body: form });
    if (!res.ok) return failed<{ logoUrl: string }>(res, '/api/branding/logo');
    return res.json() as Promise<{ logoUrl: string }>;
  },

  removeLogo: async (): Promise<void> => {
    const res = await fetch(`${BASE}/api/branding/logo`, { method: 'DELETE', credentials: 'include' });
    if (!res.ok) await failed<void>(res, '/api/branding/logo');
  },

  getTelegram: () =>
    req<{ displayName?: string; aboutText?: string; ownBot?: boolean }>('/api/connectors/telegram/branding'),

  saveTelegram: (body: { displayName: string; aboutText: string }) =>
    req<{ ok: boolean }>('/api/connectors/telegram/branding', { method: 'PATCH', body: JSON.stringify(body) }),

  setTelegramPicture: async (): Promise<void> => {
    const res = await fetch(`${BASE}/api/connectors/telegram/branding/picture`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!res.ok) await failed<void>(res, '/api/connectors/telegram/branding/picture');
  },

  update: (body: Partial<Pick<OrgBranding, 'displayName' | 'logoUrl' | 'emailFromName' | 'customDomain'>>) =>
    req<{ branding: OrgBranding }>('/api/branding', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  registerEmailDomain: (domain: string) =>
    req<{ domain: { id: string; name: string; status: string; records: DnsRecord[] } }>('/api/branding/email-domain', {
      method: 'POST',
      body: JSON.stringify({ domain }),
    }),

  getEmailDomainDns: () =>
    req<{ domain: string; status: string; verified: boolean; records: DnsRecord[] }>('/api/branding/email-domain/dns'),

  verifyEmailDomain: () =>
    req<{ domain: string; status: string; verified: boolean }>('/api/branding/email-domain/verify', { method: 'POST' }),

  removeEmailDomain: () => req<{ ok: boolean }>('/api/branding/email-domain', { method: 'DELETE' }),

  getCustomDomain: () =>
    req<{
      domain: string | null;
      verified: boolean;
      verifiedAt: string | null;
      dnsRecords: CnameDnsRecord[];
      cnameTarget: string;
    }>('/api/branding/custom-domain'),

  verifyCustomDomain: () =>
    req<{ verified: boolean; message: string; domain: string }>('/api/branding/custom-domain/verify', {
      method: 'POST',
    }),

  removeCustomDomain: () => req<{ ok: boolean }>('/api/branding/custom-domain', { method: 'DELETE' }),
};

// ─── Link Unfurl ───────────────────────────────────────────────────────────

export const unfurl = {
  preview: (url: string) =>
    req<{
      preview: {
        url: string;
        title: string | null;
        description: string | null;
        image: string | null;
        siteName: string | null;
      } | null;
      reason?: string;
    }>('/api/announcements/unfurl', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),
};

// ─── Emergency Stop ────────────────────────────────────────────────────────

export const emergencyStop = {
  get: () => req<{ active: boolean; activatedAt: string | null }>('/api/emergency-stop'),
  activate: () => req<{ ok: boolean }>('/api/emergency-stop/activate', { method: 'POST' }),
  deactivate: () => req<{ ok: boolean }>('/api/emergency-stop/deactivate', { method: 'POST' }),
};

// ─── Announcement Templates ────────────────────────────────────────────────

export type AnnouncementTemplate = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  source: string;
  visibility: 'personal' | 'org';
  spaceId: string | null;
  shared: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

type TemplateBody = {
  name: string;
  source: string;
  category: string;
  description: string;
  visibility: string;
  shared: boolean;
};

export const announcementTemplates = {
  list: (opts: PageOptions & { spaceId?: string } = {}) =>
    req<{ templates: AnnouncementTemplate[]; nextCursor: string | null; total?: number }>(
      `/api/announcement-templates${listQueryString({ ...opts, spaceId: opts.spaceId ?? activeSpaceId() })}`,
    ),
  create: (body: Partial<TemplateBody> & Pick<TemplateBody, 'name' | 'source'>) =>
    req<{ template: AnnouncementTemplate }>('/api/announcement-templates', {
      method: 'POST',
      body: JSON.stringify(inActiveSpace(body)),
    }),
  update: (id: string, body: Partial<TemplateBody>) =>
    req<{ template: AnnouncementTemplate }>(`/api/announcement-templates/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  delete: (id: string) => req<{ ok: boolean }>(`/api/announcement-templates/${id}`, { method: 'DELETE' }),
};

// ─── Announcement Versions ─────────────────────────────────────────────────

export type AnnouncementVersion = {
  id: string;
  announcementId: string;
  version: number;
  source: string;
  savedBy: string;
  saveType: 'manual' | 'auto' | 'ai' | 'submit';
  createdAt: string;
};

export const announcementVersions = {
  list: (announcementId: string) =>
    req<{ versions: AnnouncementVersion[] }>(`/api/announcements/${announcementId}/versions`),
  save: (announcementId: string, saveType?: string) =>
    req<{ version: AnnouncementVersion }>(`/api/announcements/${announcementId}/versions`, {
      method: 'POST',
      body: JSON.stringify({ saveType }),
    }),
  restore: (announcementId: string, version: number) =>
    req<{ ok: boolean }>(`/api/announcements/${announcementId}/versions/${version}/restore`, {
      method: 'POST',
    }),
};

export const announcementCorrections = {
  send: (
    announcementId: string,
    body: { correctedSource: string; correctedTitle?: string; correctionType?: 'edit' | 'follow_up' | 'both' },
  ) =>
    req<{ correctionId: string; status: string }>(`/api/announcements/${announcementId}/correct`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};

// ─── Partner frequency ─────────────────────────────────────────────────────

export const partnerFrequency = {
  get: (partnerId: string) =>
    req<{
      partnerId: string;
      name: string;
      sentThisWeek: number;
      warnThreshold: number | null;
      blockThreshold: number | null;
    }>(`/api/partners/${partnerId}/frequency`),
};

// ─── Approval availability (OOO) ──────────────────────────────────────────

export type ApprovalAvailability = {
  available: boolean;
  unavailableUntil: string | null;
  backupUser: { id: string; name: string; email: string } | null;
};

export const approvalAvailability = {
  get: () => req<ApprovalAvailability>('/api/approval-availability'),
  update: (body: { unavailableUntil?: string | null; backupUserId?: string | null }) =>
    req<{ ok: boolean }>('/api/approval-availability', { method: 'PATCH', body: JSON.stringify(body) }),
  orgMembers: () =>
    readAllPages(
      (cursor) =>
        req<{ members: OrgMember[]; nextCursor: string | null }>(
          `/api/approval-availability/org-members${listQueryString({ limit: ALL_PAGE_SIZE, cursor })}`,
        ),
      (page) => page.members,
    ).then(({ items }) => ({ members: items })),
};

// ─── Ask AI ───────────────────────────────────────────────────────────────

export const ask = {
  query: (question: string, spaceId?: string) =>
    req<{ answer: string; queryType: string }>('/api/ask', {
      method: 'POST',
      body: JSON.stringify({ question, ...(spaceId && { spaceId }) }),
    }),
};

// ─── Personalization ──────────────────────────────────────────────────────

export type FieldDefinition = {
  id: string;
  spaceId: string;
  slug: string;
  label: string;
  fieldType: 'text' | 'number' | 'date' | 'boolean';
  required: boolean;
  createdAt: string;
};

export type CustomFieldValue = {
  id: string;
  fieldDefId: string;
  value: string | null;
  slug: string;
  label: string;
  fieldType: string;
  required: boolean;
};

export type SegmentRule = {
  field: string;
  op: 'is' | 'is_not' | 'contains' | 'starts_with' | 'is_set' | 'is_not_set';
  value?: string;
};

export type Segment = {
  id: string;
  spaceId: string;
  name: string;
  rules: SegmentRule[];
  createdAt: string;
};

export type DesignatedContact = {
  id: string;
  partnerId: string;
  name: string;
  email: string | null;
  phone: string | null;
  platform: string | null;
  platformId: string | null;
  isPrimary: boolean;
  createdAt: string;
};

export const fieldDefinitions = {
  list: (spaceId: string) =>
    req<{ fieldDefinitions: FieldDefinition[] }>(`/api/personalization/spaces/${spaceId}/field-definitions`),
  create: (spaceId: string, body: { slug: string; label: string; fieldType: string; required: boolean }) =>
    req<{ fieldDefinition: FieldDefinition }>(`/api/personalization/spaces/${spaceId}/field-definitions`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (spaceId: string, id: string, body: { label: string; required: boolean }) =>
    req<{ fieldDefinition: FieldDefinition }>(`/api/personalization/spaces/${spaceId}/field-definitions/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  delete: (spaceId: string, id: string) =>
    req(`/api/personalization/spaces/${spaceId}/field-definitions/${id}`, { method: 'DELETE' }),
};

export const customFields = {
  list: (partnerId: string) =>
    req<{ customFields: CustomFieldValue[] }>(`/api/personalization/partners/${partnerId}/custom-fields`),
  upsert: (partnerId: string, fieldDefId: string, value: string | null) =>
    req<{ customField: CustomFieldValue }>(`/api/personalization/partners/${partnerId}/custom-fields/${fieldDefId}`, {
      method: 'PUT',
      body: JSON.stringify({ value }),
    }),
};

export const segments = {
  list: (spaceId: string, opts: { cursor?: string | undefined; limit?: number | undefined } = {}) =>
    req<{ segments: Segment[]; nextCursor: string | null; total?: number }>(
      `/api/personalization/spaces/${spaceId}/segments${listQueryString(opts)}`,
    ),
  create: (spaceId: string, body: { name: string; rules: SegmentRule[] }) =>
    req<{ segment: Segment }>(`/api/personalization/spaces/${spaceId}/segments`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (spaceId: string, id: string, body: { name: string; rules: SegmentRule[] }) =>
    req<{ segment: Segment }>(`/api/personalization/spaces/${spaceId}/segments/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  delete: (spaceId: string, id: string) =>
    req(`/api/personalization/spaces/${spaceId}/segments/${id}`, { method: 'DELETE' }),
  evaluate: (spaceId: string, id: string, opts: { cursor?: string | undefined; limit?: number | undefined } = {}) =>
    req<{ partnerIds: string[]; count?: number; nextCursor: string | null }>(
      `/api/personalization/spaces/${spaceId}/segments/${id}/partners${listQueryString(opts)}`,
    ),
};

export const designatedContacts = {
  list: (partnerId: string) =>
    req<{ contacts: DesignatedContact[] }>(`/api/personalization/partners/${partnerId}/designated-contacts`),
  create: (
    partnerId: string,
    body: { name: string; email?: string; phone?: string; platform?: string; platformId?: string; isPrimary: boolean },
  ) =>
    req<{ contact: DesignatedContact }>(`/api/personalization/partners/${partnerId}/designated-contacts`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (
    partnerId: string,
    id: string,
    body: { name: string; email?: string; phone?: string; platform?: string; platformId?: string; isPrimary: boolean },
  ) =>
    req<{ contact: DesignatedContact }>(`/api/personalization/partners/${partnerId}/designated-contacts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  delete: (partnerId: string, id: string) =>
    req(`/api/personalization/partners/${partnerId}/designated-contacts/${id}`, { method: 'DELETE' }),
  sendVerificationPing: (partnerId: string, id: string) =>
    req<{ ok: boolean; method?: string; to?: string; error?: string }>(
      `/api/personalization/partners/${partnerId}/designated-contacts/${id}/verify`,
      { method: 'POST' },
    ),
};

// ─── Analytics ────────────────────────────────────────────────────────────

export const analytics = {
  delivery: (from?: string, to?: string, spaceId?: string) =>
    req<{
      byPlatform: { platform: string; sent: number; delivered: number; failed: number; rate: number }[];
      trend: { date: string; sent: number; delivered: number }[];
      totalSent: number;
      totalDelivered: number;
      totalFailed: number;
    }>(
      `/api/analytics/delivery${new URLSearchParams({ ...(from && { from }), ...(to && { to }), ...(spaceId && { spaceId }) }).toString() ? '?' + new URLSearchParams({ ...(from && { from }), ...(to && { to }), ...(spaceId && { spaceId }) }).toString() : ''}`,
    ),

  acknowledgments: (spaceId?: string) =>
    req<{
      overall: { requested: number; confirmed: number; rate: number };
      byPartner: { partnerId: string; name: string; confirmed: number; total: number; rate: number }[];
      trend: { date: string; rate: number }[];
    }>(`/api/analytics/acknowledgments${spaceId ? `?spaceId=${spaceId}` : ''}`),

  platforms: (spaceId?: string) =>
    req<{
      platforms: {
        platform: string;
        channelCount: number;
        deliveryRate: number;
        ackRate: number;
        avgResponseHours: number | null;
      }[];
    }>(`/api/analytics/platforms${spaceId ? `?spaceId=${spaceId}` : ''}`),

  links: (spaceId?: string) =>
    req<{
      topLinks: { announcementId: string; originalUrl: string; clicks: number; uniquePartners: number }[];
      totalClicks: number;
      clickToAckRate: number;
    }>(`/api/analytics/links${spaceId ? `?spaceId=${spaceId}` : ''}`),
};

// ─── Search ───────────────────────────────────────────────────────────────

export const search = {
  query: (q: string, spaceId?: string) =>
    req<{
      announcements: { id: string; title: string; status: string; createdAt: string }[];
      partners: { id: string; name: string }[];
      channels: { id: string; name: string; platform: string }[];
      conversations: { id: string; subject: string; status: string; classification: string | null }[];
    }>(`/api/search?q=${encodeURIComponent(q)}${spaceId ? `&spaceId=${spaceId}` : ''}`),
};

// ─── Campaigns ────────────────────────────────────────────────────────────

export type CampaignTotals = { draft: number; scheduled: number; sent: number };

export const campaigns = {
  list: (spaceId?: string, opts: PageOptions = {}) =>
    req<{
      nextCursor: string | null;
      total?: number;
      campaigns: {
        id: string;
        name: string;
        description: string | null;
        status: string;
        spaceId: string;
        createdAt: string;
        announcementCount: number;
      }[];
    }>(`/api/campaigns${listQueryString({ spaceId, ...opts })}`),
  get: (id: string) =>
    req<{
      campaign: { id: string; name: string; description: string | null; status: string; spaceId: string };
      announcements: {
        id: string;
        announcementId: string;
        sendOrder: number;
        title: string;
        status: string;
        createdAt: string;
      }[];
      totals: CampaignTotals;
    }>(`/api/campaigns/${id}`),
  available: (id: string, opts: PageOptions = {}) =>
    req<{
      announcements: { id: string; title: string; status: string; createdAt: string }[];
      nextCursor: string | null;
    }>(`/api/campaigns/${id}/available-announcements${listQueryString(opts)}`),
  create: (name: string, spaceId: string, description?: string) =>
    req<{ campaign: { id: string } }>('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify({ name, spaceId, ...(description && { description }) }),
    }),
  update: (id: string, body: { name?: string; description?: string; status?: string }) =>
    req<{ campaign: { id: string } }>(`/api/campaigns/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  delete: (id: string) => req(`/api/campaigns/${id}`, { method: 'DELETE' }),
  addAnnouncement: (campaignId: string, announcementId: string, sendOrder?: number) =>
    req<{ item: { id: string } }>(`/api/campaigns/${campaignId}/announcements`, {
      method: 'POST',
      body: JSON.stringify({ announcementId, ...(sendOrder !== undefined && { sendOrder }) }),
    }),
  removeAnnouncement: (campaignId: string, annId: string) =>
    req(`/api/campaigns/${campaignId}/announcements/${annId}`, { method: 'DELETE' }),
};

// ─── SMS 10DLC Registration ──────────────────────────────────────────────────

export type SmsRegistration = {
  id?: string;
  orgId?: string;
  brandSid?: string | null;
  brandStatus: string;
  brandFailureReason?: string | null;
  legalName?: string | null;
  einLast4?: string | null;
  brandType?: string | null;
  vertical?: string | null;
  websiteUrl?: string | null;
  campaignSid?: string | null;
  campaignStatus: string;
  campaignFailureReason?: string | null;
  useCase?: string | null;
  description?: string | null;
  sampleMessage1?: string | null;
  sampleMessage2?: string | null;
  brandSubmittedAt?: string | null;
  campaignSubmittedAt?: string | null;
  lastCheckedAt?: string | null;
};

export const smsRegistration = {
  get: () => req<SmsRegistration>('/api/sms/registration'),
  submitBrand: (body: {
    legalName: string;
    ein: string;
    brandType: 'STANDARD' | 'STARTER';
    vertical: string;
    websiteUrl: string;
  }) =>
    req<{ ok: boolean; brandSid: string | null }>('/api/sms/registration/brand', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  checkBrand: () =>
    req<{ brandStatus: string; brandFailureReason: string | null }>('/api/sms/registration/brand/check', {
      method: 'POST',
      body: '{}',
    }),
  submitCampaign: (body: { useCase: string; description: string; sampleMessage1: string; sampleMessage2: string }) =>
    req<{ ok: boolean; campaignSid: string | null }>('/api/sms/registration/campaign', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  checkCampaign: () =>
    req<{ campaignStatus: string; campaignFailureReason: string | null }>('/api/sms/registration/campaign/check', {
      method: 'POST',
      body: '{}',
    }),
};

// ─── SMS Credits ─────────────────────────────────────────────────────────────

export type SmsNumber = {
  id: string;
  phoneNumber: string;
  status: 'active' | 'releasing' | 'released';
  expiresAt: string;
  daysRemaining: number;
};

export type SmsNumberInfo = {
  /** Credits each rental length costs, by number of months; null when staff have not set a price. */
  prices: Record<string, number | null>;
  /** The team's shared SMS credits left. */
  credits: number;
  /** Only an Org Owner or Org Admin can rent, renew or release a number. */
  canManage: boolean;
};

export const smsNumber = {
  get: () => req<(SmsNumber | { status: 'none' }) & SmsNumberInfo>('/api/sms/number'),
  activate: (months: 3 | 6 | 12) =>
    req<{ phoneNumber: string; expiresAt: string }>('/api/sms/number/activate', {
      method: 'POST',
      body: JSON.stringify({ months }),
    }),
  renew: (months: 3 | 6 | 12) =>
    req<{ phoneNumber: string; expiresAt: string }>('/api/sms/number/renew', {
      method: 'POST',
      body: JSON.stringify({ months }),
    }),
  release: () => req<{ ok: boolean }>('/api/sms/number', { method: 'DELETE' }),
};

// ─── CSV Import ─────────────────────────────────────────────────────────────

export type ImportResult = { imported: number; skipped: number; errors: string[]; unusedColumns?: string[] };

export type DomainCheck = {
  key: 'signing' | 'returnAddress' | 'spf' | 'dmarc';
  state: 'ready' | 'warning' | 'pending' | 'unknown';
  title: string;
  detail: string;
  record?: { type: string; name: string; value: string };
};

export const csvImport = {
  partners: (spaceId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return req<ImportResult>(`/api/import/${spaceId}/partners`, { method: 'POST', body: fd });
  },
  emailChannels: (spaceId: string, file: File, audiences: string[]) => {
    const fd = new FormData();
    fd.append('file', file);
    for (const name of audiences) fd.append('audiences', name);
    fd.append('consentConfirmed', 'true');
    return req<ImportResult>(`/api/import/${spaceId}/email-channels`, { method: 'POST', body: fd });
  },
  smsChannels: (spaceId: string, file: File, audiences: string[]) => {
    const fd = new FormData();
    fd.append('file', file);
    for (const name of audiences) fd.append('audiences', name);
    return req<ImportResult>(`/api/import/${spaceId}/sms-channels`, { method: 'POST', body: fd });
  },
  addEmailContacts: (
    spaceId: string,
    contacts: { email: string; name?: string; partnerName?: string }[],
    audiences: string[],
  ) =>
    req<ImportResult>(`/api/import/${spaceId}/email-contacts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contacts, audiences, consentConfirmed: true }),
    }),
  addSmsContacts: (
    spaceId: string,
    contacts: { phone: string; name?: string; partnerName?: string }[],
    audiences: string[],
  ) =>
    req<ImportResult>(`/api/import/${spaceId}/sms-contacts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contacts, audiences }),
    }),
  templateUrl: (type: 'partners' | 'email-channels' | 'sms-channels') => `/api/import/templates/${type}`,
};

// ─── Branded Reach ────────────────────────────────────────────────────────────

// When no subscription exists the API returns { isActive: false, hasSubscription: false }
// — id, orgId and row-level fields are absent. All are optional except isActive.
export type BrandedReachSubscription = {
  id?: string;
  orgId?: string;
  isActive: boolean;
  activatedAt?: string | null;
  alphaSenderId?: string | null;
  alphaSenderApproved?: boolean;
  telegramBotUsername?: string | null;
  dedicatedWhatsappNumber?: string | null;
  dedicatedSmsNumber?: string | null;
  whatsappVerified?: boolean;
  showBrandInEmail?: boolean;
  showLogoInEmail?: boolean;
  customEmailFooter?: string | null;
  hasSubscription: boolean;
};

export const brandedReach = {
  get: () => req<BrandedReachSubscription>('/api/settings/branded-reach'),
  activate: () => req<{ ok: boolean }>('/api/settings/branded-reach/activate', { method: 'POST' }),
  deactivate: () => req<{ ok: boolean }>('/api/settings/branded-reach/deactivate', { method: 'POST' }),
  update: (body: {
    showBrandInEmail?: boolean;
    showLogoInEmail?: boolean;
    customEmailFooter?: string | null;
    alphaSenderId?: string | null;
    telegramBotUsername?: string | null;
    dedicatedWhatsappNumber?: string | null;
    dedicatedSmsNumber?: string | null;
  }) => req<{ ok: boolean }>('/api/settings/branded-reach', { method: 'PATCH', body: JSON.stringify(body) }),
  submitAlphaSender: (senderId: string) =>
    req<{ ok: boolean; note: string }>('/api/settings/branded-reach/alpha-sender/submit', {
      method: 'POST',
      body: JSON.stringify({ senderId }),
    }),
};

// ─── Scheduled Reports ────────────────────────────────────────────────────────

export type ScheduledReport = {
  id: string;
  orgId: string;
  spaceId: string | null;
  name: string;
  frequency: 'weekly' | 'monthly';
  format: 'csv' | 'pdf';
  recipientEmails: string[];
  nextSendAt: string;
  lastSentAt: string | null;
  active: boolean;
  createdAt: string;
};

export const scheduledReports = {
  list: (spaceId?: string) =>
    req<{ reports: ScheduledReport[] }>(`/api/scheduled-reports${spaceId ? `?spaceId=${spaceId}` : ''}`),
  create: (body: {
    name: string;
    frequency: 'weekly' | 'monthly';
    format?: 'csv' | 'pdf';
    recipientEmails: string[];
    spaceId?: string;
  }) =>
    req<{ report: ScheduledReport }>('/api/scheduled-reports', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  update: (
    id: string,
    body: {
      name?: string;
      frequency?: 'weekly' | 'monthly';
      recipientEmails?: string[];
      active?: boolean;
    },
  ) =>
    req<{ report: ScheduledReport }>(`/api/scheduled-reports/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  delete: (id: string) => req<void>(`/api/scheduled-reports/${id}`, { method: 'DELETE' }),
};

// ─── Conversations: AI reply suggest ─────────────────────────────────────────

export const conversationAi = {
  suggestReply: (id: string) => req<{ draft: string }>(`/api/conversations/${id}/suggest-reply`, { method: 'POST' }),
};

// ─── AI compose ───────────────────────────────────────────────────────────────

export const aiCompose = {
  draft: (brief: string) =>
    req<{ content: string }>('/api/ai/compose', {
      method: 'POST',
      body: JSON.stringify({ mode: 'draft', brief }),
    }),
  improve: (existingContent: string) =>
    req<{ content: string }>('/api/ai/compose', {
      method: 'POST',
      body: JSON.stringify({ mode: 'improve', existingContent }),
    }),
};

// ─── Email domains ────────────────────────────────────────────────────────────

export type EmailDomain = {
  id: string;
  orgId?: string;
  domain: string;
  resendDomainId?: string | null;
  status: string;
  fromName: string;
  fromAddress: string;
  dnsRecords?: DnsRecord[] | null;
  isPrimary: boolean;
  createdAt?: string;
  updatedAt?: string;
};

export const emailDomains = {
  list: () => req<{ domains: EmailDomain[] }>('/api/email-domains'),
  add: (body: { domain: string; fromName?: string; fromAddress?: string }) =>
    req<{ domain: EmailDomain }>('/api/email-domains', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  dns: (id: string) =>
    req<{
      id: string;
      domain: string;
      status: string;
      verified: boolean;
      records: DnsRecord[];
      checks?: DomainCheck[];
    }>(`/api/email-domains/${id}/dns`),
  verify: (id: string) =>
    req<{ id: string; domain: string; status: string; verified: boolean }>(`/api/email-domains/${id}/verify`, {
      method: 'POST',
    }),
  update: (id: string, body: { fromName?: string; fromAddress?: string; isPrimary?: boolean }) =>
    req<{ domain: EmailDomain }>(`/api/email-domains/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  remove: (id: string) => req<{ ok: boolean }>(`/api/email-domains/${id}`, { method: 'DELETE' }),
};

// ─── Email replies ───────────────────────────────────────────────────────────

export type ReplyDomain = {
  id: string;
  domain: string;
  mode: 'own' | 'shared' | 'off';
  replyDomain: string | null;
  replySubdomain: string | null;
  receivingStatus: string;
  lastReplyAt: string | null;
};

export type ReplyStatus = {
  sharedDomain: string | null;
  sharedLastReplyAt: string | null;
  domains: ReplyDomain[];
};

export type ReplyRecords = { status: string; records: DnsRecord[] };

export const inboundEmail = {
  status: () => req<ReplyStatus>('/api/inbound-email/status'),
  setUp: (id: string) => req<ReplyRecords>(`/api/inbound-email/domains/${id}/reply-domain`, { method: 'POST' }),
  records: (id: string) => req<ReplyRecords>(`/api/inbound-email/domains/${id}/reply-domain`),
  check: (id: string) => req<ReplyRecords>(`/api/inbound-email/domains/${id}/verify`, { method: 'POST' }),
};

export const replyFileUrl = (conversationId: string, fileId: string): string =>
  `${BASE}/api/conversations/${conversationId}/attachments/${fileId}`;

// ─── Push notifications ────────────────────────────────────────────────────────

export const push = {
  getVapidKey: () => req<{ publicKey: string }>('/api/push/vapid-public-key'),
  subscribe: (body: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    req<{ ok: boolean }>('/api/push/subscribe', { method: 'POST', body: JSON.stringify(body) }),
  unsubscribe: (endpoint: string) =>
    req<{ ok: boolean }>('/api/push/subscribe', { method: 'DELETE', body: JSON.stringify({ endpoint }) }),
};

export type ManagedBotRequest = {
  id: string;
  platform: 'telegram' | 'slack';
  status: 'pending' | 'fulfilled' | 'rejected' | 'cancelled';
  botDisplayName: string;
  botUsername: string;
  notes: string;
  adminNotes: string;
  requestedAt: string;
  fulfilledAt: string | null;
};

export type ManagedBotRequestInput = {
  platform: 'telegram' | 'slack';
  botDisplayName: string;
  botUsername?: string;
  notes?: string;
};

export const managedBots = {
  submitRequest: (body: ManagedBotRequestInput) =>
    req<{ ok: boolean; requestId: string }>('/api/managed-bots/request', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  myRequests: () => req<{ requests: ManagedBotRequest[] }>('/api/managed-bots/my-requests'),
  cancelRequest: (id: string) => req<{ ok: boolean }>(`/api/managed-bots/my-requests/${id}`, { method: 'DELETE' }),
};

export const slackInstallLink = {
  /** Public: no sign-in. Returns the Slack approval URL, or the status the server answered with. */
  async open(secret: string): Promise<{ url: string } | { status: number }> {
    const res = await fetch(`${BASE}/api/connectors/slack/install-link/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret }),
    });
    const body = (await res.json().catch(() => ({}))) as { url?: string };
    return res.ok && body.url ? { url: body.url } : { status: res.status };
  },
};
