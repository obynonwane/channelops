import { BASE, listQueryString, req, type PageOptions } from './api';
import { readAllPages } from './read-all-pages';
import { activeSpaceId, inActiveSpace } from './recent-spaces';

export type ConnectionLook = { displayName: string | null; description: string | null; logoUrl: string | null };

export type BotConnection = {
  id: string;
  platform: string;
  name: string;
  status: string;
  shared: boolean;
  channelCount: number;
  needsAttention: number;
  look: ConnectionLook;
  spaceLooks: number;
};

export type DeletePreview = {
  name: string;
  channelsRemoved: { id: string; name: string }[];
  channelsRemovedTotal: number;
  alsoRemoved: string[];
};

export type LookChange = { displayName?: string; description?: string; logoUrl?: string };

export type OwnSlackAppInput = { name: string; clientId: string; clientSecret: string; signingSecret: string };
export type OwnSlackAppSaved = { connectionId: string; redirectUrl: string; eventsUrl: string };

export const connectionsApi = {
  addSlackApp: (input: OwnSlackAppInput) =>
    req<OwnSlackAppSaved>('/api/connectors/slack/apps', { method: 'POST', body: JSON.stringify(input) }),
  listPage: (platform: string, opts: PageOptions = {}) =>
    req<{ connections: BotConnection[]; nextCursor: string | null }>(
      `/api/connections${listQueryString({ platform, ...opts })}`,
    ),
  listAll: async (platform: string) =>
    (
      await readAllPages(
        (cursor) => connectionsApi.listPage(platform, { cursor }),
        (page) => page.connections,
      )
    ).items,
  saveLook: (id: string, look: LookChange) =>
    req<{ ok: boolean }>(`/api/connections/${id}/branding`, { method: 'PUT', body: JSON.stringify(look) }),
  saveSpaceLook: (id: string, spaceId: string, look: LookChange) =>
    req<{ ok: boolean }>(`/api/connections/${id}/branding/spaces/${spaceId}`, {
      method: 'PUT',
      body: JSON.stringify(look),
    }),
  removeSpaceLook: (id: string, spaceId: string) =>
    req<{ ok: boolean }>(`/api/connections/${id}/branding/spaces/${spaceId}`, { method: 'DELETE' }),
  audiences: (id: string) =>
    req<{ audiences: { id: string; name: string }[] }>(
      `/api/connections/${id}/audiences${listQueryString({ spaceId: activeSpaceId() })}`,
    ),
  setAudiences: (id: string, audienceIds: string[]) =>
    req<{ ok: boolean }>(`/api/connections/${id}/audiences`, {
      method: 'PUT',
      body: JSON.stringify(inActiveSpace({ audienceIds })),
    }),
  deletePreview: (id: string) => req<DeletePreview>(`/api/connections/${id}/delete-preview`),
  remove: (id: string) => req<{ ok: boolean }>(`/api/connections/${id}`, { method: 'DELETE' }),
};

/** Where a Slack app is installed from; the active Space becomes the home of the channels it brings. */
export const slackAppInstallUrl = (connectionId: string, spaceId: string | null) =>
  `${BASE}/api/connectors/slack/apps/${connectionId}/install${spaceId ? `?spaceId=${spaceId}` : ''}`;
