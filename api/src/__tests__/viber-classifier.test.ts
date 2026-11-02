import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { mockCreate } = vi.hoisted(() => ({ mockCreate: vi.fn() }));

vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn(function (this: Record<string, unknown>) {
    this['messages'] = { create: mockCreate };
  }),
}));

import { classifyViberMessage } from '../services/viber-classifier.js';

function makeResponse(text: string) {
  return { content: [{ type: 'text', text }] };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
});

describe('classifyViberMessage', () => {
  it('returns promotional for a marketing message', async () => {
    mockCreate.mockResolvedValue(makeResponse(
      '{"category":"promotional","confidence":"high","reason":"Promotional offer detected."}'
    ));
    const result = await classifyViberMessage('Get 20% off your next order!');
    expect(result.category).toBe('promotional');
    expect(result.confidence).toBe('high');
  });

  it('returns transactional for an order update', async () => {
    mockCreate.mockResolvedValue(makeResponse(
      '{"category":"transactional","confidence":"high","reason":"Order status update."}'
    ));
    const result = await classifyViberMessage('Your order #1234 has been shipped.');
    expect(result.category).toBe('transactional');
  });

  it('defaults to promotional with low confidence when JSON parse fails', async () => {
    mockCreate.mockResolvedValue(makeResponse('not valid json'));
    const result = await classifyViberMessage('Some message');
    expect(result.category).toBe('promotional');
    expect(result.confidence).toBe('low');
  });

  it('defaults to promotional when category is unrecognised', async () => {
    mockCreate.mockResolvedValue(makeResponse(
      '{"category":"marketing","confidence":"high","reason":"Test."}'
    ));
    const result = await classifyViberMessage('Some message');
    expect(result.category).toBe('promotional');
    expect(result.confidence).toBe('low');
  });

  it('defaults to promotional when Anthropic call throws', async () => {
    mockCreate.mockRejectedValue(new Error('network error'));
    const result = await classifyViberMessage('Some message');
    expect(result.category).toBe('promotional');
    expect(result.confidence).toBe('low');
  });
});
