import type { Db } from '../db/index.js';
import { readPage } from '../lib/paging.js';
import { listAdminAuditPage } from '../repositories/admin/admin-accounts.js';
import { listOrgMembersForStaffPage, listOrgsForStaffPage, listUsersForStaffPage } from '../repositories/admin/orgs.js';

type Page = { limit: number; cursor?: string | undefined };

export const staffOrgsPage = (db: Db, page: Page & { search?: string | undefined }) =>
  readPage(page, 'time', (p) => listOrgsForStaffPage(db, { ...p, search: page.search }));

export const staffOrgMembersPage = (db: Db, orgId: string, page: Page) =>
  readPage(page, 'time', (p) => listOrgMembersForStaffPage(db, orgId, p));

export const staffUsersPage = (db: Db, page: Page & { email?: string | undefined; name?: string | undefined }) =>
  readPage(page, 'time', (p) => listUsersForStaffPage(db, { ...p, email: page.email, name: page.name }));

export const staffAuditPage = (
  db: Db,
  page: Page & {
    targetId?: string | undefined;
    action?: string | undefined;
    exactAction?: boolean | undefined;
    actor?: string | undefined;
  },
) =>
  readPage(page, 'time', (p) =>
    listAdminAuditPage(db, {
      ...p,
      targetId: page.targetId,
      action: page.action,
      exactAction: page.exactAction,
      actor: page.actor,
    }),
  );
