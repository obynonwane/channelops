import { describe, it, expect, vi, beforeEach } from 'vitest';

const getAppName = vi.fn();
vi.mock('../db/lib/system-settings.js', () => ({ getAppName }));

const { publicBrandingRoute } = await import('../routes/public-branding.js');

const get = () => publicBrandingRoute.fetch(new Request('http://localhost/'));

describe('public branding route', () => {
  beforeEach(() => {
    getAppName.mockReset();
  });

  it('returns the platform name without any login', async () => {
    getAppName.mockResolvedValue('ChannelOps');
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ appName: 'ChannelOps' });
  });

  it('returns whatever name is configured', async () => {
    getAppName.mockResolvedValue('Acme Notices');
    expect(await (await get()).json()).toEqual({ appName: 'Acme Notices' });
  });

  it('exposes nothing but the name', async () => {
    getAppName.mockResolvedValue('ChannelOps');
    const body = (await (await get()).json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['appName']);
  });
});
