/**
 * CRM sync processor — fetches contacts from a connected CRM and upserts them as partners.
 *
 * Supports: HubSpot, Salesforce, Pipedrive, Attio.
 * Triggered by POST /api/crm/sync (manual) or on a daily schedule.
 */

import { eq, and, asc, sql } from 'drizzle-orm';
import { createDb, crmConnections, decryptSecret, partners, spaces } from '../db/index.js';
import type { Db } from '../db/client.js';

export type CrmSyncJob = {
  orgId: string;
  provider: 'hubspot' | 'salesforce' | 'pipedrive' | 'attio' | 'airtable' | 'notion';
  connectionId: string;
};

type PartnerRecord = {
  name: string;
  crmId: string;
  email: string | null;
  company: string | null;
};

// ── Provider fetchers ─────────────────────────────────────────────────────────

async function fetchHubSpot(accessToken: string): Promise<PartnerRecord[]> {
  const res = await fetch(
    'https://api.hubapi.com/crm/v3/objects/contacts?properties=firstname,lastname,company,email&limit=100',
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok) throw new Error(`HubSpot API error: ${res.status}`);
  const data = (await res.json()) as { results: Array<{ id: string; properties: Record<string, string> }> };
  return (data.results ?? []).map((r) => ({
    crmId: r.id,
    name:
      [r.properties['firstname'], r.properties['lastname']].filter(Boolean).join(' ') ||
      r.properties['company'] ||
      `HubSpot Contact ${r.id}`,
    email: r.properties['email'] || null,
    company: r.properties['company'] || null,
  }));
}

async function fetchSalesforce(accessToken: string): Promise<PartnerRecord[]> {
  const q = encodeURIComponent('SELECT Id,FirstName,LastName,Account.Name,Email FROM Contact LIMIT 200');
  const res = await fetch(`https://login.salesforce.com/services/data/v58.0/query?q=${q}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Salesforce API error: ${res.status}`);
  const data = (await res.json()) as { records: Array<Record<string, unknown>> };
  return (data.records ?? []).map((r) => {
    const acct =
      typeof r['Account'] === 'object' && r['Account'] !== null
        ? (r['Account'] as Record<string, unknown>)['Name']
        : undefined;
    return {
      crmId: String(r['Id'] ?? ''),
      name: [r['FirstName'], r['LastName']].filter(Boolean).join(' ') || String(acct ?? '') || `SF Contact ${r['Id']}`,
      email: r['Email'] ? String(r['Email']) : null,
      company: acct ? String(acct) : null,
    };
  });
}

async function fetchPipedrive(accessToken: string): Promise<PartnerRecord[]> {
  const res = await fetch('https://api.pipedrive.com/v1/persons?limit=100', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Pipedrive API error: ${res.status}`);
  const data = (await res.json()) as { data: Array<Record<string, unknown>> };
  return (data.data ?? []).map((r) => {
    const emails = (r['email'] as Array<{ value: string }> | undefined) ?? [];
    return {
      crmId: String(r['id'] ?? ''),
      name: String(r['name'] ?? `Pipedrive Person ${r['id']}`),
      email: emails[0]?.value || null,
      company: r['org_name'] ? String(r['org_name']) : null,
    };
  });
}

async function fetchAttio(accessToken: string): Promise<PartnerRecord[]> {
  const res = await fetch('https://api.attio.com/v2/objects/people/records/query', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ limit: 200 }),
  });
  if (!res.ok) throw new Error(`Attio API error: ${res.status}`);
  const data = (await res.json()) as {
    data: Array<{ id: { record_id: string }; values: Record<string, Array<{ value: unknown }>> }>;
  };
  return (data.data ?? []).map((r) => {
    const firstName = String((r.values['first_name']?.[0]?.value as string | undefined) ?? '');
    const lastName = String((r.values['last_name']?.[0]?.value as string | undefined) ?? '');
    const email = r.values['email_addresses']?.[0]?.value;
    return {
      crmId: r.id.record_id,
      name: [firstName, lastName].filter(Boolean).join(' ') || `Attio Person ${r.id.record_id}`,
      email: typeof email === 'string' ? email : null,
      company: null,
    };
  });
}

const CIPHERTEXT = /^[0-9a-f]{24}:[0-9a-f]*:[0-9a-f]{32}$/;

/** Decrypts a stored token, or returns it as is when it was saved before tokens were encrypted. */
function readToken(value: string): string {
  return CIPHERTEXT.test(value) ? decryptSecret(value) : value;
}

async function fetchAirtable(meta: Record<string, unknown>): Promise<PartnerRecord[]> {
  const storedToken = meta['access_token'];
  const baseId = meta['base_id'];
  const tableName = meta['table_name'];
  if (typeof storedToken !== 'string' || typeof baseId !== 'string' || typeof tableName !== 'string') {
    throw new Error('Airtable connection missing required meta fields');
  }
  const accessToken = readToken(storedToken);

  const res = await fetch(
    `https://api.airtable.com/v0/${encodeURIComponent(baseId)}/${encodeURIComponent(tableName)}?maxRecords=200`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok) throw new Error(`Airtable API error: ${res.status}`);
  const data = (await res.json()) as { records: Array<{ id: string; fields: Record<string, unknown> }> };

  return (data.records ?? []).map((r) => {
    const f = r.fields;
    const name =
      (typeof f['Name'] === 'string' ? f['Name'] : null) ??
      (typeof f['Full Name'] === 'string' ? f['Full Name'] : null) ??
      (typeof f['Contact Name'] === 'string' ? f['Contact Name'] : null) ??
      `Airtable Record ${r.id}`;
    const email =
      (typeof f['Email'] === 'string' ? f['Email'] : null) ?? (typeof f['email'] === 'string' ? f['email'] : null);
    const company =
      (typeof f['Company'] === 'string' ? f['Company'] : null) ??
      (typeof f['Organization'] === 'string' ? f['Organization'] : null);
    return { crmId: r.id, name, email, company };
  });
}

async function fetchNotion(meta: Record<string, unknown>): Promise<PartnerRecord[]> {
  const storedToken = meta['access_token'];
  const databaseId = meta['database_id'];
  if (typeof storedToken !== 'string' || typeof databaseId !== 'string') {
    throw new Error('Notion connection missing access_token or database_id');
  }
  const accessToken = readToken(storedToken);

  const res = await fetch(`https://api.notion.com/v1/databases/${databaseId}/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ page_size: 200 }),
  });
  if (!res.ok) throw new Error(`Notion API error: ${res.status}`);

  type NotionProp = {
    type: string;
    title?: Array<{ plain_text?: string }>;
    email?: string;
    rich_text?: Array<{ plain_text?: string }>;
  };
  const data = (await res.json()) as { results: Array<{ id: string; properties: Record<string, NotionProp> }> };

  return (data.results ?? []).map((page) => {
    const props = page.properties;
    let name = `Notion Page ${page.id}`;
    let email: string | null = null;
    let company: string | null = null;

    for (const [key, prop] of Object.entries(props)) {
      if (prop.type === 'title' && prop.title?.[0]?.plain_text) {
        name = prop.title[0].plain_text;
      }
      if (prop.type === 'email' && prop.email) {
        email = prop.email;
      }
      const kl = key.toLowerCase();
      if (prop.type === 'rich_text' && (kl === 'company' || kl === 'organization')) {
        company = prop.rich_text?.[0]?.plain_text ?? null;
      }
    }
    return { crmId: page.id, name, email, company };
  });
}

// ── Upsert partners ───────────────────────────────────────────────────────────

async function spaceForSyncedPartners(db: Db, orgId: string): Promise<string | null> {
  const space = await db.query.spaces.findFirst({
    columns: { id: true },
    where: and(eq(spaces.orgId, orgId), eq(spaces.status, 'active')),
    orderBy: [asc(spaces.createdAt), asc(spaces.id)],
  });
  return space?.id ?? null;
}

async function knownCrmIds(db: Db, orgId: string, provider: string): Promise<Set<string>> {
  const rows = await db
    .select({ crmId: sql<string | null>`${partners.meta}->>'crm_id'` })
    .from(partners)
    .where(and(eq(partners.orgId, orgId), sql`${partners.meta}->>'crm_source' = ${provider}`));
  return new Set(rows.flatMap((r) => (r.crmId ? [r.crmId] : [])));
}

/** Adds the contacts not added before; null when the organisation has no active Space to put them in. */
async function syncPartners(db: Db, orgId: string, provider: string, records: PartnerRecord[]): Promise<number | null> {
  if (records.length === 0) return 0;
  // A connection belongs to the organisation, not to a Space: synced partners go to the oldest active Space.
  const spaceId = await spaceForSyncedPartners(db, orgId);
  if (!spaceId) return null;
  const known = await knownCrmIds(db, orgId, provider);
  let count = 0;
  for (const rec of records) {
    if (known.has(rec.crmId)) continue;
    known.add(rec.crmId);
    await db.insert(partners).values({
      orgId,
      spaceId,
      name: rec.name,
      meta: {
        crm_id: rec.crmId,
        crm_source: provider,
        ...(rec.email !== null && { email: rec.email }),
        ...(rec.company !== null && { company: rec.company }),
      },
    });
    count++;
  }
  return count;
}

// ── Main processor ────────────────────────────────────────────────────────────

export async function processCrmSync(data: CrmSyncJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { orgId, provider, connectionId } = data;

  const conn = await db.query.crmConnections.findFirst({
    where: and(eq(crmConnections.id, connectionId), eq(crmConnections.orgId, orgId)),
  });

  if (!conn || conn.status !== 'connected') {
    console.warn(`[crm-sync] connection ${connectionId} not found or not connected`);
    return;
  }

  const meta: Record<string, unknown> = (conn.meta as Record<string, unknown> | null) ?? {};
  const storedToken = meta['access_token'];
  if (typeof storedToken !== 'string') {
    console.error(`[crm-sync] no access_token for connection ${connectionId}`);
    await db.update(crmConnections).set({ status: 'error' }).where(eq(crmConnections.id, connectionId));
    return;
  }
  const accessToken = readToken(storedToken);

  let records: PartnerRecord[];
  try {
    if (provider === 'hubspot') records = await fetchHubSpot(accessToken);
    else if (provider === 'salesforce') records = await fetchSalesforce(accessToken);
    else if (provider === 'pipedrive') records = await fetchPipedrive(accessToken);
    else if (provider === 'attio') records = await fetchAttio(accessToken);
    else if (provider === 'airtable') records = await fetchAirtable(meta);
    else if (provider === 'notion') records = await fetchNotion(meta);
    else throw new Error(`Unknown provider: ${provider}`);
  } catch (err) {
    console.error(`[crm-sync] fetch failed for ${provider}:`, err);
    await db.update(crmConnections).set({ status: 'error' }).where(eq(crmConnections.id, connectionId));
    throw err;
  }

  const synced = await syncPartners(db, orgId, provider, records);
  if (synced === null) {
    console.warn(`[crm-sync] org ${orgId} has no active Space; nothing synced`);
    await db.update(crmConnections).set({ status: 'error' }).where(eq(crmConnections.id, connectionId));
    return;
  }

  await db.update(crmConnections).set({ lastSyncedAt: new Date() }).where(eq(crmConnections.id, connectionId));

  console.log(`[crm-sync] ${provider} synced ${synced} contacts for org=${orgId}`);
}
