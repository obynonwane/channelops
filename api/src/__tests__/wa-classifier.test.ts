import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockCreate } = vi.hoisted(() => ({ mockCreate: vi.fn() }));

vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn(function (this: Record<string, unknown>) {
    this['messages'] = { create: mockCreate };
  }),
}));

import { classifyWaMessage } from '../services/wa-classifier.js';

function makeResponse(text: string) {
  return { content: [{ type: 'text', text }] };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
});

describe('classifyWaMessage', () => {
  it('returns marketing for a promotional message', async () => {
    mockCreate.mockResolvedValue(makeResponse(
      '{"category":"marketing","confidence":"high","reason":"Promotional offer detected."}'
    ));
    const result = await classifyWaMessage('🎉 Get 20% off your next order!');
    expect(result.category).toBe('marketing');
    expect(result.confidence).toBe('high');
  });

  it('returns utility for a transactional alert', async () => {
    mockCreate.mockResolvedValue(makeResponse(
      '{"category":"utility","confidence":"high","reason":"Order update notification."}'
    ));
    const result = await classifyWaMessage('Your order #1234 has been shipped.');
    expect(result.category).toBe('utility');
  });

  it('defaults to marketing with low confidence when JSON parse fails', async () => {
    mockCreate.mockResolvedValue(makeResponse('not valid json at all'));
    const result = await classifyWaMessage('Some message');
    expect(result.category).toBe('marketing');
    expect(result.confidence).toBe('low');
  });

  it('defaults to marketing with low confidence when category is unrecognised', async () => {
    mockCreate.mockResolvedValue(makeResponse(
      '{"category":"promotional","confidence":"high","reason":"Test."}'
    ));
    const result = await classifyWaMessage('Some message');
    expect(result.category).toBe('marketing');
    expect(result.confidence).toBe('low');
  });

  it('defaults to marketing when Anthropic call throws', async () => {
    mockCreate.mockRejectedValue(new Error('network error'));
    const result = await classifyWaMessage('Some message');
    expect(result.category).toBe('marketing');
    expect(result.confidence).toBe('low');
  });
});
