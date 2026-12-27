import { and, eq, inArray } from 'drizzle-orm';
import type { createDb } from '../db/index.js';
import { orgEmailDomains, spaces } from '../db/index.js';
import { emailSender } from './email-sender.js';

type Db = ReturnType<typeof createDb>;

/** The domains an email can be sent from: the announcement's and the Space's choice, then the organisation's primary. */
export async function loadSenderDomains(
  db: Db,
  orgId: string,
  chosenIds: Array<string | null | undefined>,
  primary: typeof orgEmailDomains.$inferSelect | undefined,
) {
  const ids = chosenIds.filter((id): id is string => !!id);
  const chosen =
    ids.length > 0
      ? await db.query.orgEmailDomains.findMany({
          where: and(inArray(orgEmailDomains.id, ids), eq(orgEmailDomains.orgId, orgId)),
        })
      : [];
  return [...chosen, ...(primary ? [primary] : [])];
}

type SenderSpace = { emailDomainId: string | null; emailFromAddress: string; emailFromName: string };
type PrimaryDomain = typeof orgEmailDomains.$inferSelect | undefined;

/** The sender of one email announcement, from the Space and primary domain already loaded: its own domain, then its Space's, then the organisation's, then the connection's. */
export async function senderFor(
  db: Db,
  announcement: { orgId: string; emailDomainId: string | null },
  loaded: { space: SenderSpace | undefined | null; primary: PrimaryDomain },
  connection: { fromEmail: string; fromName: string },
) {
  const { space, primary } = loaded;
  const domains = await loadSenderDomains(
    db,
    announcement.orgId,
    [announcement.emailDomainId, space?.emailDomainId],
    primary,
  );
  return emailSender(
    { announcementDomainId: announcement.emailDomainId ?? '', space: space ?? undefined, domains },
    connection,
  );
}

export async function senderForAnnouncement(
  db: Db,
  announcement: { orgId: string; spaceId: string; emailDomainId: string | null },
  connection: { fromEmail: string; fromName: string },
) {
  const [space, primary] = await Promise.all([
    db.query.spaces.findFirst({
      where: eq(spaces.id, announcement.spaceId),
      columns: { emailDomainId: true, emailFromAddress: true, emailFromName: true },
    }),
    db.query.orgEmailDomains.findFirst({
      where: and(eq(orgEmailDomains.orgId, announcement.orgId), eq(orgEmailDomains.isPrimary, true)),
    }),
  ]);
  return senderFor(db, announcement, { space, primary }, connection);
}
