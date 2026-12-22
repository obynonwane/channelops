import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

const { getDb } = await import('../database.js');
const { listDeciders } = await import('../repositories/space-join-requests.js');
const { signUpTestOrg, addTestMember, removeTestOrg } = await import('./helpers/test-org.js');

type Org = Awaited<ReturnType<typeof signUpTestOrg>>;
type Member = Awaited<ReturnType<typeof addTestMember>>;
let org: Org;
let operator: Member;
let drafter: Member;

beforeAll(async () => {
  org = await signUpTestOrg('deciders');
  operator = await addTestMember(org, 'deciders-op', 'space_operator');
  drafter = await addTestMember(org, 'deciders-dr', 'space_drafter');
});

afterAll(async () => {
  await operator.remove();
  await drafter.remove();
  await removeTestOrg(org);
});

describe('who is told about a request to join', () => {
  it('includes the Space Operators, who may answer it, and not Drafters', async () => {
    const ids = (await listDeciders(getDb(), org.orgId, org.spaceId)).map((d) => d.id);
    expect(ids).toContain(org.userId);
    expect(ids).toContain(operator.userId);
    expect(ids).not.toContain(drafter.userId);
  });
});
