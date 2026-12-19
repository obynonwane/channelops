/** GET /api/connectors/slack/connections/:id/scope-check tells the integrations page which permissions to ask for again. Requires a live DATABASE_URL. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../database.js';
import { platformConnections } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

let org: TestOrg;
const connectionIds: Record<string, string> = {};

const BASE = ['channels:read', 'groups:read', 'chat:write', 'chat:write.public', 'chat:write.customize', 'users:read'];

beforeAll(async () => {
  org = await signUpTestOrg('slackscope');
  const db = getDb();
  const cases: Record<string, string[]> = {
    old: BASE,
    current: [...BASE, 'files:write', 'channels:join'],
    partial: [...BASE, 'files:write'],
  };
  for (const [name, grantedScopes] of Object.entries(cases)) {
    const [conn] = await db
      .insert(platformConnections)
      .values({ orgId: org.orgId, platform: 'slack', name, status: 'active', meta: { grantedScopes } })
      .returning({ id: platformConnections.id });
    connectionIds[name] = conn!.id;
  }
}, 30_000);

afterAll(() => removeTestOrg(org));

const check = async (name: string) =>
  (await (await org.call('GET', `/api/connectors/slack/connections/${connectionIds[name]}/scope-check`)).json()) as {
    hasUploads: boolean;
  };

describe('scope-check hasUploads', () => {
  it('is false for a workspace connected before uploads and joining were asked for', async () => {
    expect((await check('old')).hasUploads).toBe(false);
  });

  it('is false when only one of the two permissions was granted', async () => {
    expect((await check('partial')).hasUploads).toBe(false);
  });

  it('is true when both were granted', async () => {
    expect((await check('current')).hasUploads).toBe(true);
  });
});
