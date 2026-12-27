import { describe, it, expect, vi } from 'vitest';

const anthropic = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create: anthropic.create };
  },
}));
vi.mock('../db/index.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSystemSetting: async () => '1000',
}));

vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
const { formatForPlatform } = await import('../services/formatter.js');

describe('formatting a message that has fields', () => {
  it('tells the model to keep each {{field}} as written and sends the message untouched', async () => {
    anthropic.create.mockResolvedValue({ content: [{ type: 'text', text: 'Hi {{first_name|there}}' }] });
    const result = await formatForPlatform('Hi {{first_name|there}}', 'slack', 'Hello');
    const call = anthropic.create.mock.calls[0]![0] as { system: string; messages: { content: string }[] };
    expect(call.system).toContain('Keep every {{field}}');
    expect(call.messages[0]?.content).toContain('Hi {{first_name|there}}');
    expect(result.text).toBe('Hi {{first_name|there}}');
  });
});
