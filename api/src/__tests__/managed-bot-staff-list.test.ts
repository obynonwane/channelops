import { describe, it, expect, vi } from 'vitest';
import { Hono } from 'hono';

const listManagedBotRequestsPage = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../repositories/admin/managed-bots.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listManagedBotRequestsPage,
  getOrgNameForStaff: async () => 'Acme',
}));

describe('staff list of managed bot requests', () => {
  it('never carries a stored bot token', async () => {
    listManagedBotRequestsPage.mockResolvedValue({
      rows: [
        {
          id: 'r-1',
          orgId: 'org-1',
          status: 'fulfilled',
          botUsername: 'acme_bot',
          encryptedToken: 'CIPHERTEXT-OF-A-SECRET',
          sortKey: '2026-12-30 10:00:00+00',
        },
      ],
    });
    const { adminManagedBotsRoute } = await import('../routes/admin-managed-bots.js');
    const app = new Hono().route('/admin', adminManagedBotsRoute);
    const res = await app.request('/admin/managed-requests?status=all');
    const text = await res.text();
    expect(text).toContain('acme_bot');
    expect(text).not.toContain('CIPHERTEXT-OF-A-SECRET');
  });
});
