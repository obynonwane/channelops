/**
 * Editing a monitor rule: a body with only conditions or only destinations is saved, and a write that fails part-way
 * leaves nothing half done. Requires a live DATABASE_URL; the throwaway organisation is removed in afterAll.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { getDb } from '../database.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

type Rule = {
  id: string;
  conditions: { value: string }[];
  destinations: { config: { to: string } }[];
};

let org: TestOrg;
let monitorId = '';
const rulesPath = () => `/api/monitors/${monitorId}/rules`;
const condition = (value: string) => ({ field: 'status_code', operator: 'eq', value });
const destination = (to: string) => ({ type: 'email', config: { to } });
const listRules = async () => ((await (await org.call('GET', rulesPath())).json()) as { rules: Rule[] }).rules;
const createRule = async (name: string) => {
  const res = await org.call('POST', rulesPath(), {
    name,
    conditions: [condition('500')],
    destinations: [destination('a@example.com')],
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { rule: Rule }).rule;
};

beforeAll(async () => {
  org = await signUpTestOrg('rule-edit');
  const created = await org.call('POST', '/api/endpoint-monitors', { name: 'm', url: 'https://example.com/health' });
  monitorId = ((await created.json()) as { monitor: { id: string } }).monitor.id;
  const db = getDb();
  await db.execute(sql`
    CREATE OR REPLACE FUNCTION test_reject_boom_destination() RETURNS trigger AS $$
    BEGIN
      IF NEW.config->>'to' = 'boom@example.com' THEN RAISE EXCEPTION 'boom'; END IF;
      RETURN NEW;
    END $$ LANGUAGE plpgsql`);
  await db.execute(sql`
    CREATE TRIGGER test_reject_boom BEFORE INSERT ON endpoint_monitor_rule_destinations
    FOR EACH ROW EXECUTE FUNCTION test_reject_boom_destination()`);
});

afterAll(async () => {
  const db = getDb();
  await db.execute(sql`DROP TRIGGER IF EXISTS test_reject_boom ON endpoint_monitor_rule_destinations`);
  await db.execute(sql`DROP FUNCTION IF EXISTS test_reject_boom_destination()`);
  await removeTestOrg(org);
});

describe('PATCH /api/monitors/:monitorId/rules/:ruleId', () => {
  it('saves a body with only conditions', async () => {
    const rule = await createRule('only conditions');
    const res = await org.call('PATCH', `${rulesPath()}/${rule.id}`, { conditions: [condition('503')] });
    expect(res.status).toBe(200);
    const saved = (await listRules()).find((r) => r.id === rule.id);
    expect(saved?.conditions.map((c) => c.value)).toEqual(['503']);
    expect(saved?.destinations).toHaveLength(1);
  });

  it('saves a body with only destinations', async () => {
    const rule = await createRule('only destinations');
    const res = await org.call('PATCH', `${rulesPath()}/${rule.id}`, { destinations: [destination('b@example.com')] });
    expect(res.status).toBe(200);
    const saved = (await listRules()).find((r) => r.id === rule.id);
    expect(saved?.destinations.map((d) => d.config.to)).toEqual(['b@example.com']);
    expect(saved?.conditions.map((c) => c.value)).toEqual(['500']);
  });

  it('keeps the old conditions when the new destinations cannot be saved', async () => {
    const rule = await createRule('atomic edit');
    const res = await org.call('PATCH', `${rulesPath()}/${rule.id}`, {
      conditions: [condition('418')],
      destinations: [destination('boom@example.com')],
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    const saved = (await listRules()).find((r) => r.id === rule.id);
    expect(saved?.conditions.map((c) => c.value)).toEqual(['500']);
    expect(saved?.destinations.map((d) => d.config.to)).toEqual(['a@example.com']);
  });
});

describe('POST /api/monitors/:monitorId/rules', () => {
  it('leaves no rule behind when its destinations cannot be saved', async () => {
    const before = (await listRules()).length;
    const res = await org.call('POST', rulesPath(), {
      name: 'half made',
      conditions: [condition('500')],
      destinations: [destination('boom@example.com')],
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await listRules()).toHaveLength(before);
  });
});
