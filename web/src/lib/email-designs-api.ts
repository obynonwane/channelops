import { BASE, failed, req } from './api';
import type { Block } from './email-blocks';

export type Band = { text: string; background: string | null; imageUrl: string | null; textColor: string | null };
export type DesignContent = {
  version: 1;
  font: 'sans' | 'serif';
  colors: { page: string; card: string; accent: string; text: string };
  logoUrl: string | null;
  header: Band;
  footer: Band;
  blocks?: Block[];
};
export type EmailDesign = {
  id: string;
  spaceId: string;
  name: string;
  content: DesignContent;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};
export type DesignPreview = { html: string; text: string; bytes: number; warnings: string[]; tooLarge: boolean };
export type PreviewInput = {
  spaceId: string;
  design: DesignContent;
  signature: string;
  subject: string;
  bodyText: string;
  ack: boolean;
};

/** Stands for the design a draft already holds when the saved design it came from is gone. */
export const KEPT_DESIGN = 'kept';

export const emptyBand = (): Band => ({ text: '', background: null, imageUrl: null, textColor: null });

export const newDesign = (): DesignContent => ({
  version: 1,
  font: 'sans',
  colors: { page: '#F4F1EC', card: '#FFFFFF', accent: 'var(--color-brand)', text: '#1A1815' },
  logoUrl: null,
  header: emptyBand(),
  footer: emptyBand(),
});

const json = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });

export const emailDesigns = {
  list: (spaceId: string) =>
    req<{ designs: EmailDesign[]; nextCursor?: string | null }>(
      `/api/email-designs?spaceId=${encodeURIComponent(spaceId)}&limit=100`,
    ),
  create: (body: { spaceId: string; name: string; content: DesignContent }) =>
    req<{ design: EmailDesign }>('/api/email-designs', json(body)),
  copy: (id: string) => req<{ design: EmailDesign }>(`/api/email-designs/${id}/copy`, { method: 'POST' }),
  update: (id: string, body: { name?: string; content?: DesignContent }) =>
    req<{ design: EmailDesign }>(`/api/email-designs/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  remove: (id: string) => req<{ ok: boolean }>(`/api/email-designs/${id}`, { method: 'DELETE' }),
  preview: (body: PreviewInput) => req<DesignPreview>('/api/email-designs/preview', json(body)),
  uploadImage: async (spaceId: string, file: File): Promise<string> => {
    const form = new FormData();
    form.append('file', file);
    const path = `/api/email-designs/images?spaceId=${encodeURIComponent(spaceId)}`;
    const res = await fetch(`${BASE}${path}`, { method: 'POST', credentials: 'include', body: form });
    if (!res.ok) return failed<string>(res, path);
    return ((await res.json()) as { url: string }).url;
  },
};

export type LibraryImage = {
  id: string;
  name: string;
  url: string;
  sizeBytes: number;
  createdAt: string;
  canRemove: boolean;
};

export const emailImages = {
  list: (spaceId: string, cursor?: string) =>
    req<{ images: LibraryImage[]; nextCursor?: string | null }>(
      `/api/email-images?spaceId=${encodeURIComponent(spaceId)}&limit=48${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
    ),
  remove: (id: string) => req<{ ok: boolean }>(`/api/email-images/${id}`, { method: 'DELETE' }),
};

export const emailSignature = {
  get: () => req<{ signature: string | null }>('/api/email-signature'),
  save: (signature: string) =>
    req<{ signature: string }>('/api/email-signature', { method: 'PUT', body: JSON.stringify({ signature }) }),
  remove: () => req<{ ok: boolean }>('/api/email-signature', { method: 'DELETE' }),
};
