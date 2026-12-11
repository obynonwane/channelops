import { req } from './api';

export type CreditBalance = { type: string; allowance: number; topup: number };

export type TeamMemberCredits = {
  id: string;
  name: string;
  email: string;
  wallets: CreditBalance[];
  spent: Record<string, number>;
};

export type TeamCredits = {
  windowDays: number;
  pendingRequests: number;
  reserve: CreditBalance[];
  members: TeamMemberCredits[];
};

export type CreditRequestRow = {
  id: string;
  requesterUserId: string;
  requesterName: string | null;
  creditType: string;
  amount: number;
  note: string | null;
  status: 'pending' | 'approved' | 'declined';
  createdAt: string;
};

export type RemovalItem = { kind: 'announcement' | 'reminder'; id: string; title: string; sendAt: string | null };

export type RemovalPreview = {
  person: { id: string; name: string; email: string };
  takeEffectAt: string | null;
  items: RemovalItem[];
};

export type RemovalAnswer = {
  kind: RemovalItem['kind'];
  id: string;
  action: 'reassign' | 'cancel';
  toUserId?: string;
};

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export const creditsApi = {
  mine: () => req<{ wallets: CreditBalance[]; reserve?: CreditBalance[] }>('/api/credits'),
  team: () => req<TeamCredits>('/api/credits/team'),
  buy: (packId: string, toUserId: string | null) =>
    req<{ url: string }>(`/api/credits/packs/${packId}/buy`, post({ toUserId })),
  moveToPerson: (userId: string, type: string, amount: number) =>
    req<{ ok: boolean }>('/api/credits/transfers', post({ kind: 'reserve_to_person', userId, type, amount })),
  requests: () => req<{ pendingCount: number; requests: CreditRequestRow[] }>('/api/credits/requests'),
  ask: (type: string, amount: number, note?: string) =>
    req<{ request: CreditRequestRow }>('/api/credits/requests', post({ type, amount, ...(note ? { note } : {}) })),
  approve: (id: string, amount?: number) =>
    req<{ ok: boolean }>(`/api/credits/requests/${id}/approve`, post(amount === undefined ? {} : { amount })),
  decline: (id: string) => req<{ ok: boolean }>(`/api/credits/requests/${id}/decline`, post({})),
};

export const removalApi = {
  preview: (userId: string) => req<RemovalPreview>(`/api/team/members/${userId}/removal`),
  remove: (userId: string, answers: RemovalAnswer[]) =>
    req<{ takeEffectAt: string | null; immediate: boolean }>(`/api/team/members/${userId}/removal`, post({ answers })),
  undo: (userId: string) => req<{ ok: boolean }>(`/api/team/members/${userId}/removal`, { method: 'DELETE' }),
};
