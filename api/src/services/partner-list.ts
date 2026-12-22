import type { Db } from '../db/index.js';
import { listPartnersPage, type PartnerListFilter } from '../repositories/partner-list.js';
import { listSegmentsPage, type SegmentRule } from '../repositories/personalization.js';
import { listSegmentMatchesPage } from '../repositories/segment-match.js';
import { cursorOf, pageOf } from '../lib/paging.js';

type Page = { limit: number; cursor?: string | undefined };

export async function partnersPage(db: Db, orgId: string, spaceId: string, filter: PartnerListFilter, page: Page) {
  const after = cursorOf(page.cursor);
  if (after === 'bad') return 'bad_cursor' as const;
  const { rows, total } = await listPartnersPage(db, orgId, spaceId, filter, { limit: page.limit, after });
  const { items, nextCursor } = pageOf(rows, page.limit, (row) => row.sortKey);
  return { items: items.map(({ sortKey: _sortKey, ...row }) => row), nextCursor, total };
}

export async function segmentsPage(db: Db, spaceId: string, page: Page) {
  const after = cursorOf(page.cursor);
  if (after === 'bad') return 'bad_cursor' as const;
  const { rows, total } = await listSegmentsPage(db, spaceId, { limit: page.limit, after });
  const { items, nextCursor } = pageOf(rows, page.limit, (row) => row.sortKey);
  return { items: items.map(({ sortKey: _sortKey, ...row }) => row), nextCursor, total };
}

export async function segmentMatchesPage(db: Db, orgId: string, rules: SegmentRule[], page: Page) {
  const after = cursorOf(page.cursor);
  if (after === 'bad') return 'bad_cursor' as const;
  const { rows, total } = await listSegmentMatchesPage(db, orgId, rules, { limit: page.limit, after });
  const { items, nextCursor } = pageOf(rows, page.limit, (row) => row.sortKey);
  return { partnerIds: items.map((row) => row.id), nextCursor, total };
}
