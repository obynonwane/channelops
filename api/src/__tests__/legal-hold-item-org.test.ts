/**
 * An item can be put on a legal hold only when it belongs to the caller's organisation.
 * Requires a live DATABASE_URL; the throwaway organisations are removed in afterAll.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import {
  addTestMember,
  createTestPartner,
  removeTestOrg,
  signUpTestOrg,
  type TestMember,
  type TestOrg,
} from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let mine: TestOrg;
let theirs: TestOrg;
let holdId = '';
let viewer: TestMember;
let myPartnerId = '';
let theirPartnerId = '';

const addItem = (itemType: string, itemId: string) =>
  mine.call('POST', `/api/legal-holds/${holdId}/items`, { itemType, itemId });

beforeAll(async () => {
  mine = await signUpTestOrg('hold-item-mine');
  theirs = await signUpTestOrg('hold-item-theirs');
  viewer = await addTestMember(mine, 'hold-item-viewer', 'space_viewer');
  myPartnerId = await createTestPartner(mine);
  theirPartnerId = await createTestPartner(theirs);
  const created = await mine.call('POST', '/api/legal-holds', { name: 'Case' });
  holdId = ((await created.json()) as { id: string }).id;
});

afterAll(async () => {
  await viewer.remove();
  await removeTestOrg(mine);
  await removeTestOrg(theirs);
});

describe('POST /api/legal-holds/:id/items', () => {
  it('accepts a partner of the same organisation', async () => {
    expect((await addItem('partner', myPartnerId)).status).toBe(201);
  });

  it("refuses another organisation's partner", async () => {
    expect((await addItem('partner', theirPartnerId)).status).toBe(404);
  });

  it('refuses an id that does not exist', async () => {
    expect((await addItem('announcement', crypto.randomUUID())).status).toBe(404);
    expect((await addItem('conversation', crypto.randomUUID())).status).toBe(404);
  });

  it("refuses another organisation's announcement", async () => {
    const created = await theirs.call('POST', '/api/announcements', {
      spaceId: theirs.spaceId,
      title: 'Theirs',
      source: 'Theirs',
    });
    const { announcement } = (await created.json()) as { announcement: { id: string } };
    expect((await addItem('announcement', announcement.id)).status).toBe(404);
  });

  it('refuses a member who is not an org owner or admin', async () => {
    const res = await viewer.call('POST', `/api/legal-holds/${holdId}/items`, {
      itemType: 'partner',
      itemId: myPartnerId,
    });
    expect(res.status).toBe(403);
  });

  it('takes no item once the hold is released', async () => {
    const created = await mine.call('POST', '/api/legal-holds', { name: 'Released' });
    const releasedId = ((await created.json()) as { id: string }).id;
    expect((await mine.call('DELETE', `/api/legal-holds/${releasedId}`)).status).toBe(204);
    const res = await mine.call('POST', `/api/legal-holds/${releasedId}/items`, {
      itemType: 'partner',
      itemId: myPartnerId,
    });
    expect(res.status).toBe(404);
  });
});
