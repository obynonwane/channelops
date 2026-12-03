import { describe, it, expect, afterEach, vi } from 'vitest';
import { aiModel, aiMaxTokens, validateAiConfig, type AiTier } from '../lib/ai-models.js';

const HAIKU = 'claude-haiku-4-5-20251001';
const SONNET = 'claude-sonnet-4-6';

const TODAY: Record<AiTier, [string, number]> = {
  compose: [SONNET, 2048],
  classify: [HAIKU, 256],
  moderate: [HAIKU, 128],
  inboundClassify: [HAIKU, 128],
  monitor: [HAIKU, 100],
  replyDraft: [HAIKU, 300],
  translate: [HAIKU, 2048],
  review: [HAIKU, 512],
  chat: [HAIKU, 1024],
  assist: [HAIKU, 1024],
  ask: [HAIKU, 512],
};

afterEach(() => vi.unstubAllEnvs());

describe('ai-models', () => {
  it.each(Object.entries(TODAY))('%s resolves to the model and limit used before', (tier, [model, maxTokens]) => {
    expect(aiModel(tier as AiTier)).toBe(model);
    expect(aiMaxTokens(tier as AiTier)).toBe(maxTokens);
  });

  it('AI_MODEL_<TIER> overrides the default', () => {
    vi.stubEnv('AI_MODEL_INBOUND_CLASSIFY', 'claude-test-model');
    expect(aiModel('inboundClassify')).toBe('claude-test-model');
  });

  it('the older variable names still work, and the new name wins over them', () => {
    vi.stubEnv('AI_CHAT_MODEL', 'legacy-model');
    expect(aiModel('chat')).toBe('legacy-model');
    vi.stubEnv('AI_MODEL_CHAT', 'new-model');
    expect(aiModel('chat')).toBe('new-model');
  });

  it('AI_MAX_TOKENS_<TIER> overrides the default limit', () => {
    vi.stubEnv('AI_MAX_TOKENS_MONITOR', '200');
    expect(aiMaxTokens('monitor')).toBe(200);
  });

  it('an empty variable counts as unset', () => {
    vi.stubEnv('AI_MODEL_ASK', '  ');
    expect(aiModel('ask')).toBe(HAIKU);
  });

  it('rejects a token limit that is not a positive whole number', () => {
    vi.stubEnv('AI_MAX_TOKENS_ASK', 'lots');
    expect(() => aiMaxTokens('ask')).toThrow('AI_MAX_TOKENS_ASK');
    vi.stubEnv('AI_MAX_TOKENS_ASK', '-5');
    expect(() => aiMaxTokens('ask')).toThrow('AI_MAX_TOKENS_ASK');
    vi.stubEnv('AI_MAX_TOKENS_ASK', '1.5');
    expect(() => aiMaxTokens('ask')).toThrow('AI_MAX_TOKENS_ASK');
  });

  it('validateAiConfig passes on the defaults and fails on a bad value', () => {
    expect(() => validateAiConfig()).not.toThrow();
    vi.stubEnv('AI_MAX_TOKENS_REVIEW', '0');
    expect(() => validateAiConfig()).toThrow('AI_MAX_TOKENS_REVIEW');
  });

  it('importing the system settings does not read the AI variables', async () => {
    vi.stubEnv('AI_MAX_TOKENS_COMPOSE', 'abc');
    vi.resetModules();
    await expect(import('../db/lib/system-settings.js')).resolves.toBeDefined();
  });
});
