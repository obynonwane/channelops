import { randomBytes } from 'crypto';
import { and, eq, sql } from 'drizzle-orm';
import { linkClicks, type createDb } from '../db/index.js';
import { apiPublicUrl } from './web-app-url.js';

type Where = { announcementId: string; channelId: string; partnerId?: string | null };

const LINK = /https?:\/\/[^\s)"'<>|]+/g;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

const splitLink = (match: string) => {
  const url = match.replace(TRAILING_PUNCTUATION, '');
  return { url, trailing: match.slice(url.length) };
};

/**
 * Swaps each link in the text for a tracked short link. A link keeps the short code its channel was first given, so a
 * click is credited to that channel and partner. The lookup is locked per announcement and channel because dispatch jobs
 * of one channel can run side by side. A tracking failure sends the text as it was: losing click counts is better than losing the message.
 */
export async function trackLinks(db: ReturnType<typeof createDb>, where: Where, text: string): Promise<string> {
  const urls = [...new Set((text.match(LINK) ?? []).map((m) => splitLink(m).url))];
  if (urls.length === 0) return text;
  try {
    const codes = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${where.announcementId + where.channelId}))`);
      const found = new Map<string, string>();
      for (const url of urls) {
        const existing = await tx.query.linkClicks.findFirst({
          where: and(
            eq(linkClicks.announcementId, where.announcementId),
            eq(linkClicks.channelId, where.channelId),
            eq(linkClicks.originalUrl, url),
          ),
        });
        const shortCode = existing?.shortCode ?? randomBytes(6).toString('base64url');
        if (!existing) {
          await tx.insert(linkClicks).values({
            announcementId: where.announcementId,
            channelId: where.channelId,
            ...(where.partnerId && { partnerId: where.partnerId }),
            originalUrl: url,
            shortCode,
          });
        }
        found.set(url, shortCode);
      }
      return found;
    });
    const appUrl = apiPublicUrl();
    return text.replace(LINK, (match) => {
      const { url, trailing } = splitLink(match);
      return `${appUrl}/c/${codes.get(url)}${trailing}`;
    });
  } catch (err) {
    console.error('[link-tracking] sending the links untracked:', err);
    return text;
  }
}
