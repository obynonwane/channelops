import { describe, it, expect, vi } from 'vitest';
import { Hono } from 'hono';

const listManagedBotRequestsForStaff = vi.fn();

vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-for-managed-bot-staff-list');
vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({ orgContext: vi.fn() }));
vi.mock('../routes/admin.js', () => ({ verifyAdminSession: async () => true }));
vi.mock('../repositories/admin/managed-bots.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listManagedBotRequestsForStaff,
  getOrgNameForStaff: async () => 'Acme',
}));

describe('staff list of managed bot requests', () => {
  it('never carries a stored bot token', async () => {
    listManagedBotRequestsForStaff.mockResolvedValue([
      {
        id: 'r-1',
        orgId: 'org-1',
        status: 'fulfilled',
        botUsername: 'acme_bot',
        encryptedToken: 'CIPHERTEXT-OF-A-SECRET',
      },
    ]);
    const { managedBotsRoute } = await import('../routes/managed-bots.js');
    const app = new Hono().route('/api/managed-bots', managedBotsRoute);
    const res = await app.request('/api/managed-bots/admin/requests?status=all', {
      headers: { 'x-admin-token': 'staff-token' },
    });
    const text = await res.text();
    expect(text).toContain('acme_bot');
    expect(text).not.toContain('CIPHERTEXT-OF-A-SECRET');
  });
});
