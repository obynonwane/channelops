import { Hono } from 'hono';
import { zipSync } from 'fflate';
import { orgContext } from '../middleware/org-context.js';
import { requireOrgAdmin } from '../middleware/space-access.js';
import { getDb } from '../database.js';
import { loadOrgExportData } from '../repositories/data-export.js';
import type { HonoEnv } from '../hono-types.js';

export const exportRoute = new Hono<HonoEnv>();

exportRoute.use(orgContext, requireOrgAdmin('Only Org Owners and Org Admins can export the organisation’s data.'));

function toCsv(headers: string[], rows: (string | number | boolean | null | undefined)[][]): Uint8Array {
  const escape = (v: string | number | boolean | null | undefined): string => {
    if (v == null) return '';
    const s = String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(','), ...rows.map((r) => r.map(escape).join(','))];
  return new TextEncoder().encode(lines.join('\n'));
}

// GET /api/exports — describe what will be exported
exportRoute.get('/', async (c) => {
  return c.json({
    exports: [],
    includedData: ['Announcements & delivery logs', 'Partners', 'Channels', 'Audit log'],
    format: 'zip (CSV files)',
    note: 'POST to /api/exports to generate and download your data.',
  });
});

// POST /api/exports — generate and stream a ZIP with all CSVs
exportRoute.post('/', async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const {
    announcementRows: annRows,
    deliveryRows: dlRows,
    partnerRows,
    channelRows,
    auditRows,
  } = await loadOrgExportData(db, orgId);

  const announcementsCsv = toCsv(
    ['id', 'title', 'status', 'created_at', 'send_at', 'created_by_email'],
    annRows.map((r) => [
      r.id,
      r.title,
      r.status,
      r.createdAt?.toISOString() ?? '',
      r.sendAt?.toISOString() ?? '',
      r.createdByEmail ?? '',
    ]),
  );

  const deliveryLogCsv = toCsv(
    ['announcement_id', 'announcement_title', 'channel_name', 'platform', 'status', 'sent_at', 'error'],
    dlRows.map((r) => [
      r.announcementId,
      r.announcementTitle,
      r.channelName,
      r.platform,
      r.status,
      r.sentAt?.toISOString() ?? '',
      r.error ?? '',
    ]),
  );

  const partnersCsv = toCsv(
    ['id', 'name', 'created_at'],
    partnerRows.map((r) => [r.id, r.name, r.createdAt?.toISOString() ?? '']),
  );

  const channelsCsv = toCsv(
    ['id', 'partner_name', 'platform', 'name', 'env', 'created_at'],
    channelRows.map((r) => [r.id, r.partnerName ?? '', r.platform, r.name, r.env, r.createdAt?.toISOString() ?? '']),
  );

  const auditLogCsv = toCsv(
    ['action', 'actor_email', 'target_type', 'target_id', 'created_at', 'ip_address'],
    auditRows.map((r) => [
      r.action,
      r.actorEmail ?? '',
      r.targetType ?? '',
      r.targetId ?? '',
      r.createdAt?.toISOString() ?? '',
      r.ipAddress ?? '',
    ]),
  );

  const dateStr = new Date().toISOString().slice(0, 10);
  const zip = zipSync({
    'announcements.csv': announcementsCsv,
    'delivery_log.csv': deliveryLogCsv,
    'partners.csv': partnersCsv,
    'channels.csv': channelsCsv,
    'audit_log.csv': auditLogCsv,
  });

  c.header('Content-Type', 'application/zip');
  c.header('Content-Disposition', `attachment; filename="channelops-export-${dateStr}.zip"`);
  return c.body(zip);
});
