import { listQueryString, req, type PageOptions } from './api';
import { readAllPages } from './read-all-pages';

export type ConnectionLook = { displayName: string | null; description: string | null; logoUrl: string | null };

export type BotConnection = {
  id: string;
  platform: string;
  name: string;
  status: string;
  shared: boolean;
  channelCount: number;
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

export const connectionsApi = {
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
  audiences: (id: string) => req<{ audiences: { id: string; name: string }[] }>(`/api/connections/${id}/audiences`),
  setAudiences: (id: string, audienceIds: string[]) =>
    req<{ ok: boolean }>(`/api/connections/${id}/audiences`, { method: 'PUT', body: JSON.stringify({ audienceIds }) }),
  deletePreview: (id: string) => req<DeletePreview>(`/api/connections/${id}/delete-preview`),
  remove: (id: string) => req<{ ok: boolean }>(`/api/connections/${id}`, { method: 'DELETE' }),
};
