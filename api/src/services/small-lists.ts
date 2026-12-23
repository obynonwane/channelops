import type { Db, DbOrTx } from '../db/index.js';
import { readPage } from '../lib/paging.js';
import { listApiKeysPage } from '../repositories/api-keys.js';
import { listAudiencesPage } from '../repositories/audiences.js';
import { listCampaignsPage } from '../repositories/campaigns.js';
import { listLabelsPage } from '../repositories/labels.js';
import { listVisibleAnnouncementTemplatesPage } from '../repositories/announcement-templates.js';

type Page = { limit: number; cursor?: string | undefined };

export const apiKeysPage = (db: Db, orgId: string, page: Page) =>
  readPage(page, 'time', (p) => listApiKeysPage(db, orgId, p));

export const labelsPage = (db: Db, orgId: string, page: Page) =>
  readPage(page, 'text', (p) => listLabelsPage(db, orgId, p));

export const audiencesPage = (db: DbOrTx, orgId: string, page: Page) =>
  readPage(page, 'text', (p) => listAudiencesPage(db, orgId, p));

export const templatesPage = (db: Db, orgId: string, userId: string, page: Page) =>
  readPage(page, 'text', (p) => listVisibleAnnouncementTemplatesPage(db, orgId, userId, p));

export const campaignsPage = (db: Db, orgId: string, spaceId: string | undefined, page: Page) =>
  readPage(page, 'time', (p) => listCampaignsPage(db, orgId, spaceId, p));
