import { normaliseTags } from '../services/partner-tags.js';
import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getDb } from '../database.js';
import { insertChannelIfNew } from '../repositories/channels.js';
import { spaceFor } from '../lib/partner-access.js';
import { findConnectionForPlatform } from '../repositories/platform-connections.js';
import { importPartner, insertPartnerIfNew } from '../repositories/partners.js';
import { orgContext } from '../middleware/org-context.js';
import { PICK_AUDIENCE } from '../repositories/audiences.js';
import { audiencesField, resolveAudiences } from '../services/audiences.js';
import { matchImportColumns, saveRowFields } from '../services/import-fields.js';
import type { HonoEnv } from '../hono-types.js';

const CONSENT_MESSAGE = 'Confirm that the people you are adding expect to hear from your organisation by email.';

export const importRoute = new Hono<HonoEnv>();
importRoute.use(orgContext);

/** Importing adds partners and channels to a Space, so the caller must be able to see it and be its Operator. */
const requireSpaceInOrg: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const access = await spaceFor(c, c.req.param('spaceId') ?? '', true);
  if (access.response) return access.response;
  await next();
};

async function batchAudienceIds(where: { orgId: string; spaceId: string }, userId: string, names: string[]) {
  return (await resolveAudiences(getDb(), where, userId, names)).map((a) => a.id);
}

/** The audiences a CSV upload names in its repeated "audiences" form field. */
function csvAudiences(formData: FormData) {
  return audiencesField.safeParse(formData.getAll('audiences').filter((v): v is string => typeof v === 'string'));
}

function csvEmailRefusal(formData: FormData, audiencesPicked: boolean): string | null {
  if (!audiencesPicked) return PICK_AUDIENCE;
  return formData.get('consentConfirmed') === 'true' ? null : CONSENT_MESSAGE;
}

/** Parse a simple CSV. Returns header array + rows as string arrays. */
function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { headers: [], rows: [] };

  function splitLine(line: string): string[] {
    const result: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    result.push(cur.trim());
    return result;
  }

  const headers = splitLine(lines[0]!).map((h) => h.toLowerCase());
  const rows = lines.slice(1).map(splitLine);
  return { headers, rows };
}

function col(headers: string[], row: string[], name: string): string {
  const idx = headers.indexOf(name);
  return idx >= 0 ? (row[idx] ?? '').trim() : '';
}

/** Normalise to E.164 (basic — strips non-digits, prepends + if missing) */
function normalisePhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return null;
  return digits.startsWith('1') || digits.length === 11 ? `+${digits}` : `+1${digits}`;
}

// ── POST /api/import/:spaceId/partners ───────────────────────────────────────
// CSV columns: name, email (opt), phone (opt), tags (opt, comma-sep)
importRoute.post('/:spaceId/partners', requireSpaceInOrg, async (c) => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('spaceId');

  const formData = await c.req.formData().catch(() => null);
  if (!formData) return c.json({ error: 'Expected multipart/form-data with a "file" field' }, 400);

  const file = formData.get('file');
  if (!file || typeof file === 'string') return c.json({ error: 'No file uploaded' }, 400);

  const text = await (file as File).text();
  const { headers, rows } = parseCsv(text);

  if (!headers.includes('name')) {
    return c.json({ error: 'CSV must have a "name" column' }, 422);
  }

  const db = getDb();
  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const [idx, row] of rows.entries()) {
    const name = col(headers, row, 'name');
    if (!name) {
      skipped++;
      continue;
    }

    try {
      await importPartner(db, {
        orgId,
        spaceId,
        name,
        meta: {
          ...(col(headers, row, 'email') && { contactEmail: col(headers, row, 'email') }),
          ...(col(headers, row, 'phone') && { phone: col(headers, row, 'phone') }),
          ...(col(headers, row, 'tags') && {
            tags: normaliseTags(col(headers, row, 'tags')),
          }),
        },
      });
      imported++;
    } catch (err) {
      errors.push(`Row ${idx + 2}: ${err instanceof Error ? err.message : String(err)}`);
      skipped++;
    }
  }

  return c.json({ imported, skipped, errors });
});

// ── POST /api/import/:spaceId/email-channels ─────────────────────────────────
// CSV columns: name, email, partner_name (opt)
importRoute.post('/:spaceId/email-channels', requireSpaceInOrg, async (c) => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('spaceId');

  const formData = await c.req.formData().catch(() => null);
  if (!formData) return c.json({ error: 'Expected multipart/form-data with a "file" field' }, 400);
  const file = formData.get('file');
  if (!file || typeof file === 'string') return c.json({ error: 'No file uploaded' }, 400);

  const picked = csvAudiences(formData);
  const refusal = csvEmailRefusal(formData, picked.success);
  if (refusal || !picked.success) return c.json({ error: refusal ?? PICK_AUDIENCE }, 400);

  const text = await (file as File).text();
  const { headers, rows } = parseCsv(text);

  if (!headers.includes('email')) return c.json({ error: 'CSV must have an "email" column' }, 422);

  const db = getDb();

  // Find the org's email platform connection
  const emailConn = await findConnectionForPlatform(db, orgId, 'email');
  if (!emailConn) return c.json({ error: 'No email connection found. Connect an email channel first.' }, 400);

  const audienceIds = await batchAudienceIds({ orgId, spaceId }, c.get('userId'), picked.data);
  const fields = await matchImportColumns(db, { orgId, spaceId }, headers, ['name', 'email', 'partner_name']);
  let imported = 0,
    skipped = 0;
  const errors: string[] = [];

  for (const [idx, row] of rows.entries()) {
    const email = col(headers, row, 'email');
    const name = col(headers, row, 'name') || email;
    const partnerName = col(headers, row, 'partner_name') || name;
    if (!email || !email.includes('@')) {
      skipped++;
      continue;
    }

    try {
      // Upsert partner
      const partnerId = await insertPartnerIfNew(db, { orgId, spaceId, name: partnerName });
      await saveRowFields(db, partnerId, row, fields);

      await insertChannelIfNew(
        db,
        {
          orgId,
          spaceId,
          assignedBy: c.get('userId'),
          platformConnectionId: emailConn.id,
          ...(partnerId ? { partnerId } : {}),
          platform: 'email',
          externalId: email,
          name,
          consentBy: c.get('userId'),
        },
        audienceIds,
      );
      imported++;
    } catch (err) {
      errors.push(`Row ${idx + 2}: ${err instanceof Error ? err.message : String(err)}`);
      skipped++;
    }
  }

  return c.json({ imported, skipped, errors, unusedColumns: fields.unusedColumns });
});

// ── POST /api/import/:spaceId/sms-channels ───────────────────────────────────
// CSV columns: name, phone_number, partner_name (opt)
importRoute.post('/:spaceId/sms-channels', requireSpaceInOrg, async (c) => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('spaceId');

  const formData = await c.req.formData().catch(() => null);
  if (!formData) return c.json({ error: 'Expected multipart/form-data with a "file" field' }, 400);
  const file = formData.get('file');
  if (!file || typeof file === 'string') return c.json({ error: 'No file uploaded' }, 400);

  const picked = csvAudiences(formData);
  if (!picked.success) return c.json({ error: PICK_AUDIENCE }, 400);

  const text = await (file as File).text();
  const { headers, rows } = parseCsv(text);

  if (!headers.includes('phone_number')) return c.json({ error: 'CSV must have a "phone_number" column' }, 422);

  const db = getDb();
  const smsConn = await findConnectionForPlatform(db, orgId, 'sms');
  if (!smsConn) return c.json({ error: 'No SMS connection found. Connect an SMS channel first.' }, 400);

  const audienceIds = await batchAudienceIds({ orgId, spaceId }, c.get('userId'), picked.data);
  const fields = await matchImportColumns(db, { orgId, spaceId }, headers, ['name', 'phone_number', 'partner_name']);
  let imported = 0,
    skipped = 0;
  const errors: string[] = [];

  for (const [idx, row] of rows.entries()) {
    const rawPhone = col(headers, row, 'phone_number');
    const phone = normalisePhone(rawPhone);
    if (!phone) {
      skipped++;
      errors.push(`Row ${idx + 2}: invalid phone "${rawPhone}"`);
      continue;
    }

    const name = col(headers, row, 'name') || phone;
    const partnerName = col(headers, row, 'partner_name') || name;

    try {
      const partnerId = await insertPartnerIfNew(db, { orgId, spaceId, name: partnerName });
      await saveRowFields(db, partnerId, row, fields);

      await insertChannelIfNew(
        db,
        {
          orgId,
          spaceId,
          assignedBy: c.get('userId'),
          platformConnectionId: smsConn.id,
          ...(partnerId ? { partnerId } : {}),
          platform: 'sms',
          externalId: phone,
          name,
        },
        audienceIds,
      );
      imported++;
    } catch (err) {
      errors.push(`Row ${idx + 2}: ${err instanceof Error ? err.message : String(err)}`);
      skipped++;
    }
  }

  return c.json({ imported, skipped, errors, unusedColumns: fields.unusedColumns });
});

// ── POST /api/import/:spaceId/email-contacts ─────────────────────────────────
// JSON body: { contacts: [{ email, name?, partnerName? }] }
const emailContactsSchema = z.object({
  contacts: z
    .array(
      z.object({
        email: z.string().email('Invalid email address'),
        name: z.string().optional(),
        partnerName: z.string().optional(),
      }),
    )
    .min(1, 'At least one contact is required')
    .max(500, 'Maximum 500 contacts per request'),
  audiences: audiencesField,
  consentConfirmed: z.literal(true, { error: CONSENT_MESSAGE }),
});

importRoute.post('/:spaceId/email-contacts', requireSpaceInOrg, zValidator('json', emailContactsSchema), async (c) => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('spaceId');
  const { contacts, audiences } = c.req.valid('json');

  const db = getDb();

  const emailConn = await findConnectionForPlatform(db, orgId, 'email');
  if (!emailConn) return c.json({ error: 'No email connection found. Connect an email channel first.' }, 400);

  const audienceIds = await batchAudienceIds({ orgId, spaceId }, c.get('userId'), audiences);
  let imported = 0,
    skipped = 0;
  const errors: string[] = [];

  for (const [idx, contact] of contacts.entries()) {
    const email = contact.email.trim().toLowerCase();
    const name = contact.name?.trim() || email.split('@')[0] || email;
    const partnerName = contact.partnerName?.trim() || name;

    try {
      const partnerId = await insertPartnerIfNew(db, { orgId, spaceId, name: partnerName });

      await insertChannelIfNew(
        db,
        {
          orgId,
          spaceId,
          assignedBy: c.get('userId'),
          platformConnectionId: emailConn.id,
          ...(partnerId ? { partnerId } : {}),
          platform: 'email',
          externalId: email,
          name,
          consentBy: c.get('userId'),
        },
        audienceIds,
      );
      imported++;
    } catch (err) {
      errors.push(`Contact ${idx + 1} (${contact.email}): ${err instanceof Error ? err.message : String(err)}`);
      skipped++;
    }
  }

  return c.json({ imported, skipped, errors });
});

// ── POST /api/import/:spaceId/sms-contacts ───────────────────────────────────
// JSON body: { contacts: [{ phone, name?, partnerName? }] }
const smsContactsSchema = z.object({
  contacts: z
    .array(
      z.object({
        phone: z.string().min(7, 'Phone number too short'),
        name: z.string().optional(),
        partnerName: z.string().optional(),
      }),
    )
    .min(1, 'At least one contact is required')
    .max(500, 'Maximum 500 contacts per request'),
  audiences: audiencesField,
});

importRoute.post('/:spaceId/sms-contacts', requireSpaceInOrg, zValidator('json', smsContactsSchema), async (c) => {
  const orgId = c.get('orgId');
  const spaceId = c.req.param('spaceId');
  const { contacts, audiences } = c.req.valid('json');

  const db = getDb();

  const smsConn = await findConnectionForPlatform(db, orgId, 'sms');
  if (!smsConn) return c.json({ error: 'No SMS connection found. Connect an SMS channel first in Integrations.' }, 400);

  const audienceIds = await batchAudienceIds({ orgId, spaceId }, c.get('userId'), audiences);
  let imported = 0,
    skipped = 0;
  const errors: string[] = [];

  for (const [idx, contact] of contacts.entries()) {
    const phone = normalisePhone(contact.phone);
    if (!phone) {
      errors.push(`Contact ${idx + 1}: invalid phone number "${contact.phone}"`);
      skipped++;
      continue;
    }
    const name = contact.name?.trim() || phone;
    const partnerName = contact.partnerName?.trim() || name;

    try {
      const partnerId = await insertPartnerIfNew(db, { orgId, spaceId, name: partnerName });

      await insertChannelIfNew(
        db,
        {
          orgId,
          spaceId,
          assignedBy: c.get('userId'),
          platformConnectionId: smsConn.id,
          ...(partnerId ? { partnerId } : {}),
          platform: 'sms',
          externalId: phone,
          name,
        },
        audienceIds,
      );
      imported++;
    } catch (err) {
      errors.push(`Contact ${idx + 1} (${contact.phone}): ${err instanceof Error ? err.message : String(err)}`);
      skipped++;
    }
  }

  return c.json({ imported, skipped, errors });
});

// ── GET /api/import/templates/:type ──────────────────────────────────────────
// Returns a CSV template for download
importRoute.get('/templates/:type', (c) => {
  const type = c.req.param('type');
  const templates: Record<string, { filename: string; content: string }> = {
    partners: {
      filename: 'partners-template.csv',
      content:
        'name,email,phone,tags\nAcme Corp,contact@acme.com,+14155550100,enterprise;west-coast\nBeta Ltd,info@beta.io,,',
    },
    'email-channels': {
      filename: 'email-channels-template.csv',
      content: 'name,email,partner_name\nJohn Smith,john@acme.com,Acme Corp\nJane Doe,jane@beta.io,Beta Ltd',
    },
    'sms-channels': {
      filename: 'sms-channels-template.csv',
      content: 'name,phone_number,partner_name\nJohn Smith,+14155550100,Acme Corp\nJane Doe,+14155550101,Beta Ltd',
    },
  };

  const template = templates[type];
  if (!template) return c.json({ error: 'Unknown template type' }, 404);

  return new Response(template.content, {
    headers: {
      'Content-Type': 'text/csv',
      'Content-Disposition': `attachment; filename="${template.filename}"`,
    },
  });
});
