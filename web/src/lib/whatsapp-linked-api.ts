import { req } from './api';
import { inActiveSpace } from './recent-spaces';

const BASE = '/api/connectors/whatsapp-linked';

export type LinkedNumber = { id: string; name: string; status: string; statusText: string; lastSeenAt: string | null };
export type LinkedPairing = { status: string; statusText: string; qr?: string; code?: string };
export type LinkedGroup = { jid: string; kind: string; name: string; canPost: boolean };
export type LinkedGroups =
  { loading: true } | { loading: false; targets: LinkedGroup[]; channelsUnavailable?: boolean };
export type LinkedStatus = {
  status: string;
  statusText: string;
  sentToday: number;
  dailyLimit: number;
  pausedAfterErrors: boolean;
  lastSeenAt: string | null;
};

export const whatsappLinked = {
  availability: () => req<{ available: boolean; noticeVersion: string }>(`${BASE}/availability`),
  numbers: () => req<{ numbers: LinkedNumber[] }>(`${BASE}/numbers`),
  acceptRisk: (noticeVersion: string) =>
    req<{ acceptanceId: string }>(`${BASE}/risk-acceptance`, {
      method: 'POST',
      body: JSON.stringify({ noticeVersion }),
    }),
  pair: (body: { acceptanceId: string; method: 'qr' | 'code'; phoneNumber?: string; connectionId?: string }) =>
    req<{ connectionId: string }>(`${BASE}/pair`, { method: 'POST', body: JSON.stringify(body) }),
  pairing: (connectionId: string) => req<LinkedPairing>(`${BASE}/pair/${connectionId}`),
  groups: (connectionId: string) => req<LinkedGroups>(`${BASE}/${connectionId}/targets`),
  addGroups: (connectionId: string, body: { jids: string[]; env: 'live' | 'test'; audiences: string[] }) =>
    req<{ channelIds: string[]; refused: string[] }>(`${BASE}/${connectionId}/targets`, {
      method: 'POST',
      body: JSON.stringify(inActiveSpace(body)),
    }),
  status: (connectionId: string) => req<LinkedStatus>(`${BASE}/${connectionId}/status`),
  unlink: (connectionId: string) => req<{ ok: true }>(`${BASE}/${connectionId}`, { method: 'DELETE' }),
};
