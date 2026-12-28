import { beforeEach, describe, expect, it, vi } from 'vitest';

const { status, configured } = vi.hoisted(() => ({ status: vi.fn(), configured: vi.fn() }));
vi.mock('../services/email-providers/registry.js', () => ({
  getEmailProvider: () => ({ name: 'ses', configured, tenants: { status } }),
}));

const { orgEmailSending } = await import('../services/org-email-sending.js');

beforeEach(() => {
  status.mockReset();
  configured.mockReset().mockReturnValue(true);
});

describe('orgEmailSending', () => {
  it.each([
    ['healthy', 'healthy'],
    ['paused', 'paused'],
    ['none', 'unused'],
  ])('reads a tenant that is %s as %s', async (tenant, state) => {
    status.mockResolvedValue(tenant);
    expect(await orgEmailSending('org-1')).toEqual({ state });
    expect(status).toHaveBeenCalledWith('org-1');
  });

  it('says not used, and asks nobody, when the provider is not set up here', async () => {
    configured.mockReturnValue(false);
    expect(await orgEmailSending('org-1')).toEqual({ state: 'unused' });
    expect(status).not.toHaveBeenCalled();
  });

  it('says it could not be checked when the provider fails, without the failure text', async () => {
    status.mockRejectedValue(new Error('AccessDenied: arn:aws:iam::111122223333:role/x'));
    expect(await orgEmailSending('org-1')).toEqual({ state: 'unknown' });
  });
});
