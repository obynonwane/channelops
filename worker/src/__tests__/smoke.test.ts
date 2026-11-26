import { describe, it, expect } from 'vitest';
import { processSmokePing } from '../processors/smoke.js';

describe('processSmokePing', () => {
  it('echoes the ping with who answered and when', async () => {
    const res = await processSmokePing({ sentAt: '2026-01-01T00:00:00.000Z' });
    expect(res.sentAt).toBe('2026-01-01T00:00:00.000Z');
    expect(typeof res.processedBy).toBe('string');
    expect(res.processedBy.length).toBeGreaterThan(0);
    expect(Number.isNaN(Date.parse(res.processedAt))).toBe(false);
  });
});
