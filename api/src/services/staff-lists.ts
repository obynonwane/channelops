import type { Db } from '../db/index.js';
import { readPage } from '../lib/paging.js';
import { listOrgMembersForStaffPage, listOrgsForStaffPage, listUsersForStaffPage } from '../repositories/admin/orgs.js';

type Page = { limit: number; cursor?: string | undefined };

export const staffOrgsPage = (db: Db, page: Page & { search?: string | undefined }) =>
  readPage(page, 'time', (p) => listOrgsForStaffPage(db, { ...p, search: page.search }));

export const staffOrgMembersPage = (db: Db, orgId: string, page: Page) =>
  readPage(page, 'time', (p) => listOrgMembersForStaffPage(db, orgId, p));

export const staffUsersPage = (db: Db, page: Page & { email?: string | undefined; name?: string | undefined }) =>
  readPage(page, 'time', (p) => listUsersForStaffPage(db, { ...p, email: page.email, name: page.name }));
