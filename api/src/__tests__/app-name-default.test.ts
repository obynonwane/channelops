import { describe, it, expect, vi, beforeEach } from 'vitest';

const findFirst = vi.fn();
vi.mock('../database.js', () => ({ getDb: () => ({ query: { systemSettings: { findFirst } } }) }));

const { getSystemSetting } = await import('../db/lib/system-settings.js');

describe('app name default', () => {
  beforeEach(() => findFirst.mockReset());

  it('is Sako when the database has no app_name row', async () => {
    findFirst.mockResolvedValue(undefined);
    expect(await getSystemSetting('app_name')).toBe('Sako');
  });

  it('keeps a name the owner set', async () => {
    findFirst.mockResolvedValue({ value: 'Acme Notices' });
    expect(await getSystemSetting('app_name')).toBe('Acme Notices');
  });
});
