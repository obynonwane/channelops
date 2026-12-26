/**
 * The role-by-route matrix for the routes that belong to the whole organisation: API keys, the export, the audit log,
 * legal holds and the emergency stop. Only an Org Owner or Org Admin may use them (the Org Owner stands in as `admin`
 * here). Requires a live DATABASE_URL.
 */
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { apiKeys, legalHolds } from '../db/index.js';
import { fresh, json, roleMatrix } from './helpers/role-matrix.js';

roleMatrix({
  label: 'role-matrix-org',
  title: 'role and route matrix: organisation-wide routes',
  cleanup: async (org) => {
    await getDb().delete(apiKeys).where(eq(apiKeys.orgId, org.orgId));
    await getDb().delete(legalHolds).where(eq(legalHolds.orgId, org.orgId));
  },
  fill: (m) => {
    const apiKey = async () =>
      (await json<{ id: string }>(m.owner.call('POST', '/api/api-keys', { name: 'F', scopes: ['read'] }, fresh()))).id;
    const hold = async () =>
      (await json<{ id: string }>(m.owner.call('POST', '/api/legal-holds', { name: 'H' }, fresh()))).id;

    m.add('GET /api-keys', 'admin', true, async () => ({ method: 'GET', path: '/api/api-keys' }));
    m.add('POST /api-keys', 'admin', true, async () => ({
      method: 'POST',
      path: '/api/api-keys',
      body: { name: 'K', scopes: ['read'] },
    }));
    m.add('DELETE /api-keys/:id', 'admin', true, async () => ({
      method: 'DELETE',
      path: `/api/api-keys/${await apiKey()}`,
    }));
    m.add('GET /export', 'admin', true, async () => ({ method: 'GET', path: '/api/export' }));
    m.add('POST /export', 'admin', true, async () => ({ method: 'POST', path: '/api/export' }));
    m.add('GET /v1/audit', 'admin', true, async () => ({ method: 'GET', path: '/v1/audit' }));
    m.add('GET /v1/export', 'admin', true, async () => ({ method: 'GET', path: '/v1/export' }));
    m.add('GET /audit', 'admin', true, async () => ({ method: 'GET', path: '/api/audit' }));
    m.add('GET /audit?spaceId (other Space)', 'admin', true, async () => ({
      method: 'GET',
      path: `/api/audit?spaceId=${m.spaceB}`,
    }));
    m.add('GET /legal-holds', 'admin', true, async () => ({ method: 'GET', path: '/api/legal-holds' }));
    m.add('GET /legal-holds/:id/items', 'admin', true, async () => ({
      method: 'GET',
      path: `/api/legal-holds/${await hold()}/items`,
    }));
    m.add('GET /emergency-stop', 'outsider', true, async () => ({ method: 'GET', path: '/api/emergency-stop' }));
    m.add('POST /emergency-stop/activate', 'admin', true, async () => ({
      method: 'POST',
      path: '/api/emergency-stop/activate',
      body: {},
    }));
    m.add('POST /emergency-stop/deactivate', 'admin', true, async () => ({
      method: 'POST',
      path: '/api/emergency-stop/deactivate',
    }));
  },
});
