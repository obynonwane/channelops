import { randomBytes } from 'crypto';
import { and, eq } from 'drizzle-orm';
import { linkClicks, type createDb } from '../db/index.js';
import { webAppUrl } from './web-app-url.js';

type Where = { announcementId: string; channelId: string; partnerId?: string | null };

/** Swaps each link in the text for a tracked short link. A link keeps the short code it was first given. */
export async function trackLinks(db: ReturnType<typeof createDb>, where: Where, text: string): Promise<string> {
  const urls = [...new Set(text.match(/https?:\/\/[^\s)"']+/g) ?? [])];
  const appUrl = webAppUrl();
  let tracked = text;
  for (const url of urls) {
    const existing = await db.query.linkClicks.findFirst({
      where: and(eq(linkClicks.announcementId, where.announcementId), eq(linkClicks.originalUrl, url)),
    });
    const shortCode = existing?.shortCode ?? randomBytes(6).toString('base64url');
    if (!existing) {
      await db.insert(linkClicks).values({
        announcementId: where.announcementId,
        channelId: where.channelId,
        ...(where.partnerId && { partnerId: where.partnerId }),
        originalUrl: url,
        shortCode,
      });
    }
    tracked = tracked.split(url).join(`${appUrl}/c/${shortCode}`);
  }
  return tracked;
}
