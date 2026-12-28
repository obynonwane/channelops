import type { Db, DbOrTx } from '../db/index.js';
import { readPage } from '../lib/paging.js';
import { listApiKeysPage } from '../repositories/api-keys.js';
import type { SpaceScope } from '../lib/space-access.js';
import { listAudiencesPage } from '../repositories/audiences.js';
import { listAnnouncementsWithoutCampaign, listCampaignsPage } from '../repositories/campaigns.js';
import {
  listActiveSpacesPage,
  listNonMembersPage,
  listSpaceMembersPage,
  listSpacesForUserPage,
} from '../repositories/spaces.js';
import { listOrgMembersPage, listPendingInvitesPage } from '../repositories/team.js';
import { listOtherMembersPage } from '../repositories/users.js';
import { listLabelsPage } from '../repositories/labels.js';
import { listVisibleAnnouncementTemplatesPage } from '../repositories/announcement-templates.js';
import { listEmailDesignsPage } from '../repositories/email-designs.js';
import { listEmailImagesPage } from '../repositories/email-images.js';

type Page = { limit: number; cursor?: string | undefined };

export const apiKeysPage = (db: Db, orgId: string, page: Page) =>
  readPage(page, 'time', (p) => listApiKeysPage(db, orgId, p));

export const labelsPage = (db: Db, orgId: string, page: Page) =>
  readPage(page, 'text', (p) => listLabelsPage(db, orgId, p));

export const audiencesPage = (db: DbOrTx, orgId: string, page: Page, scope: SpaceScope) =>
  readPage(page, 'text', (p) => listAudiencesPage(db, orgId, p, scope));

export const templatesPage = (db: Db, orgId: string, userId: string, page: Page, scope: SpaceScope) =>
  readPage(page, 'text', (p) => listVisibleAnnouncementTemplatesPage(db, orgId, userId, p, scope));

export const designsPage = (db: Db, orgId: string, page: Page, scope: SpaceScope) =>
  readPage(page, 'text', (p) => listEmailDesignsPage(db, orgId, p, scope));

export const emailImagesPage = (db: Db, orgId: string, scope: SpaceScope, page: Page) =>
  readPage(page, 'time', (p) => listEmailImagesPage(db, orgId, scope, p));

export const campaignsPage = (db: Db, orgId: string, scope: SpaceScope, page: Page) =>
  readPage(page, 'time', (p) => listCampaignsPage(db, orgId, scope, p));

export const announcementsWithoutCampaignPage = (db: Db, orgId: string, spaceId: string, page: Page) =>
  readPage(page, 'time', (p) => listAnnouncementsWithoutCampaign(db, orgId, spaceId, p));

export const mySpacesPage = (db: Db, userId: string, orgId: string, page: Page) =>
  readPage(page, 'time', (p) => listSpacesForUserPage(db, userId, orgId, p));

export const directoryPage = (db: Db, orgId: string, page: Page) =>
  readPage(page, 'time', (p) => listActiveSpacesPage(db, orgId, p));

export const spaceMembersPage = (db: Db, orgId: string, spaceId: string, page: Page) =>
  readPage(page, 'text', (p) => listSpaceMembersPage(db, orgId, spaceId, p));

export const nonMembersPage = (db: Db, orgId: string, spaceId: string, page: Page) =>
  readPage(page, 'text', (p) => listNonMembersPage(db, orgId, spaceId, p));

export const teamMembersPage = (db: Db, orgId: string, page: Page) =>
  readPage(page, 'text', (p) => listOrgMembersPage(db, orgId, p));

export const pendingInvitesPage = (db: Db, orgId: string, page: Page) =>
  readPage(page, 'time', (p) => listPendingInvitesPage(db, orgId, p));

export const otherMembersPage = (db: Db, orgId: string, exceptUserId: string, page: Page) =>
  readPage(page, 'text', (p) => listOtherMembersPage(db, orgId, exceptUserId, p));
