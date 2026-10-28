/**
 * CRM sync processor — fetches contacts from a connected CRM and upserts them as partners.
 *
 * Supports: HubSpot, Salesforce, Pipedrive, Attio.
 * Triggered by POST /api/crm/sync (manual) or on a daily schedule.
 */

import { eq, and } from 'drizzle-orm';
import { createDb, crmConnections, partners } from '../db/index.js';
import type { Db } from '../db/client.js';

export type CrmSyncJob = {
  orgId: string;
  provider: 'hubspot' | 'salesforce' | 'pipedrive' | 'attio';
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
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) throw new Error(`HubSpot API error: ${res.status}`);
  const data = await res.json() as { results: Array<{ id: string; properties: Record<string, string> }> };
  return (data.results ?? []).map(r => ({
    crmId: r.id,
    name: [r.properties['firstname'], r.properties['lastname']].filter(Boolean).join(' ') || r.properties['company'] || `HubSpot Contact ${r.id}`,
    email: r.properties['email'] || null,
    company: r.properties['company'] || null,
  }));
}

async function fetchSalesforce(accessToken: string): Promise<PartnerRecord[]> {
  const q = encodeURIComponent('SELECT Id,FirstName,LastName,Account.Name,Email FROM Contact LIMIT 200');
  const res = await fetch(
    `https://login.salesforce.com/services/data/v58.0/query?q=${q}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) throw new Error(`Salesforce API error: ${res.status}`);
  const data = await res.json() as { records: Array<Record<string, unknown>> };
  return (data.records ?? []).map(r => {
    const acct = typeof r['Account'] === 'object' && r['Account'] !== null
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
  const res = await fetch(
    'https://api.pipedrive.com/v1/persons?limit=100',
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) throw new Error(`Pipedrive API error: ${res.status}`);
  const data = await res.json() as { data: Array<Record<string, unknown>> };
  return (data.data ?? []).map(r => {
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
  const data = await res.json() as {
    data: Array<{ id: { record_id: string }; values: Record<string, Array<{ value: unknown }>> }>;
  };
  return (data.data ?? []).map(r => {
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

// ── Upsert partners ───────────────────────────────────────────────────────────

async function syncPartners(db: Db, orgId: string, provider: string, records: PartnerRecord[]): Promise<number> {
  let count = 0;
  for (const rec of records) {
    await db
      .insert(partners)
      .values({
        orgId,
        name: rec.name,
        meta: {
          crm_id: rec.crmId,
          crm_source: provider,
          ...(rec.email !== null && { email: rec.email }),
          ...(rec.company !== null && { company: rec.company }),
        },
      })
      .onConflictDoNothing();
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

  const meta = conn.meta as Record<string, unknown> | null;
  const accessToken = meta?.['access_token'];
  if (typeof accessToken !== 'string') {
    console.error(`[crm-sync] no access_token for connection ${connectionId}`);
    await db.update(crmConnections).set({ status: 'error' }).where(eq(crmConnections.id, connectionId));
    return;
  }

  let records: PartnerRecord[];
  try {
    if (provider === 'hubspot')    records = await fetchHubSpot(accessToken);
    else if (provider === 'salesforce') records = await fetchSalesforce(accessToken);
    else if (provider === 'pipedrive')  records = await fetchPipedrive(accessToken);
    else if (provider === 'attio')      records = await fetchAttio(accessToken);
    else throw new Error(`Unknown provider: ${provider}`);
  } catch (err) {
    console.error(`[crm-sync] fetch failed for ${provider}:`, err);
    await db.update(crmConnections).set({ status: 'error' }).where(eq(crmConnections.id, connectionId));
    throw err;
  }

  const synced = await syncPartners(db, orgId, provider, records);

  await db.update(crmConnections)
    .set({ lastSyncedAt: new Date() })
    .where(eq(crmConnections.id, connectionId));

  console.log(`[crm-sync] ${provider} synced ${synced} contacts for org=${orgId}`);
}
