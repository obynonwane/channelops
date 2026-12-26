import type { Db } from '../db/index.js';
import {
  deleteObject,
  getObjectBytes,
  publicStorageConfigured,
  publicUrlFor,
  putObject,
} from '../lib/object-storage.js';
import { getOrg, updateOrgBranding } from '../repositories/orgs.js';

export const LOGO_MAX_BYTES = 1024 * 1024;
export const SLACK_CUSTOMIZE_SCOPE = 'chat:write.customize';
const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg' };
const SIGNATURES: Record<string, number[]> = {
  'image/png': [0x89, 0x50, 0x4e, 0x47],
  'image/jpeg': [0xff, 0xd8, 0xff],
};

function looksLike(type: string, bytes: Buffer): boolean {
  return (SIGNATURES[type] ?? []).every((b, i) => bytes[i] === b);
}

export type LogoUpload = { type: string; size: number; bytes: Buffer };
export type LogoResult = { ok: true; logoUrl: string } | { ok: false; status: 400 | 503 | 502; error: string };

/** The storage key of a logo we stored for this org, or undefined for a pasted address or anyone else's file. */
export function logoStorageKey(orgId: string, url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const prefix = `logos/${orgId}/`;
  const at = url.indexOf(prefix);
  if (at < 0) return undefined;
  const key = url.slice(at).split(/[?#]/)[0] ?? '';
  const name = key.slice(prefix.length);
  return /^[A-Za-z0-9._-]+$/.test(name) && !name.startsWith('.') && !name.includes('..') ? key : undefined;
}

async function deleteQuietly(key: string): Promise<void> {
  try {
    await deleteObject(key);
  } catch (err) {
    console.error('Logo delete failed', err);
  }
}

export type CheckedLogo = { ok: true; ext: string } | { ok: false; status: 400 | 503; error: string };

export function checkLogoFile(file: LogoUpload): CheckedLogo {
  const ext = EXTENSIONS[file.type];
  if (!ext || !looksLike(file.type, file.bytes)) return { ok: false, status: 400, error: 'Use a PNG or JPG picture.' };
  if (file.size > LOGO_MAX_BYTES) {
    return { ok: false, status: 400, error: 'That picture is larger than 1 MB. Use a smaller one.' };
  }
  if (!publicStorageConfigured()) {
    return {
      ok: false,
      status: 503,
      error: 'Picture upload is not set up on this server yet. Ask your administrator.',
    };
  }
  return { ok: true, ext };
}

export async function storePicture(key: string, file: LogoUpload): Promise<LogoResult> {
  try {
    await putObject(key, file.bytes, file.type);
  } catch (err) {
    console.error('Logo upload failed', err);
    return { ok: false, status: 502, error: 'We could not save the picture. Try again.' };
  }
  return { ok: true, logoUrl: publicUrlFor(key) };
}

export async function uploadOrgLogo(db: Db, orgId: string, file: LogoUpload): Promise<LogoResult> {
  const checked = checkLogoFile(file);
  if (!checked.ok) return checked;
  const { ext } = checked;

  const previous = logoStorageKey(orgId, (await getOrg(db, orgId))?.logoUrl);
  const key = `logos/${orgId}/${Date.now()}.${ext}`;
  const stored = await storePicture(key, file);
  if (!stored.ok) return stored;
  const logoUrl = stored.logoUrl;
  try {
    await updateOrgBranding(db, orgId, { logoUrl });
  } catch (err) {
    await deleteQuietly(key);
    throw err;
  }
  if (previous && previous !== key) await deleteQuietly(previous);
  return { ok: true, logoUrl };
}

export async function removeOrgLogo(db: Db, orgId: string): Promise<void> {
  const previous = logoStorageKey(orgId, (await getOrg(db, orgId))?.logoUrl);
  await updateOrgBranding(db, orgId, { logoUrl: null });
  if (previous) await deleteQuietly(previous);
}

export type StoredLogo =
  { ok: true; bytes: Buffer; isJpeg: boolean } | { ok: false; reason: 'not_stored' | 'unreadable' };

export async function readStoredLogo(db: Db, orgId: string): Promise<StoredLogo> {
  const key = logoStorageKey(orgId, (await getOrg(db, orgId))?.logoUrl);
  if (!key) return { ok: false, reason: 'not_stored' };
  try {
    return { ok: true, bytes: await getObjectBytes(key), isJpeg: key.endsWith('.jpg') };
  } catch (err) {
    console.error('Logo read failed', err);
    return { ok: false, reason: 'unreadable' };
  }
}

export function logoIsStoredJpeg(orgId: string, url: string | null | undefined): boolean {
  return !!logoStorageKey(orgId, url)?.endsWith('.jpg');
}

export function slackNeedsReconnect(connections: { meta: unknown }[]): boolean {
  return connections.some((c) => {
    const granted = (c.meta as { grantedScopes?: unknown } | null)?.grantedScopes;
    return !Array.isArray(granted) || !granted.includes(SLACK_CUSTOMIZE_SCOPE);
  });
}

/** After the saved address changed some other way, drop the stored file it used to point at. */
export async function dropReplacedLogo(
  orgId: string,
  previousUrl: string | null | undefined,
  newUrl: string | null | undefined,
) {
  const previous = logoStorageKey(orgId, previousUrl);
  if (previous && previous !== logoStorageKey(orgId, newUrl)) await deleteQuietly(previous);
}
