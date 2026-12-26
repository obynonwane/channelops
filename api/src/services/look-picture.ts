import { randomBytes } from 'node:crypto';
import { checkLogoFile, storePicture, type LogoResult, type LogoUpload } from './org-logo.js';

export async function storeLookPicture(orgId: string, file: LogoUpload): Promise<LogoResult> {
  const checked = checkLogoFile(file);
  if (!checked.ok) return checked;
  const key = `logos/${orgId}/looks/look-${Date.now()}-${randomBytes(4).toString('hex')}.${checked.ext}`;
  return storePicture(key, file);
}
