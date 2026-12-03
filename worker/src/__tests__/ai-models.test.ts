import { describe, it, expect, afterEach, vi } from 'vitest';
import { aiModel, aiMaxTokens, validateAiConfig, type AiTier } from '../lib/ai-models.js';

const HAIKU = 'claude-haiku-4-5-20251001';
const SONNET = 'claude-sonnet-4-6';

const TODAY: Record<AiTier, [string, number]> = {
  compose: [SONNET, 2048],
  classify: [HAIKU, 256],
  monitor: [HAIKU, 100],
  draft: [SONNET, 1024],
};

afterEach(() => vi.unstubAllEnvs());

describe('ai-models', () => {
  it.each(Object.entries(TODAY))('%s resolves to the model and limit used before', (tier, [model, maxTokens]) => {
    expect(aiModel(tier as AiTier)).toBe(model);
    expect(aiMaxTokens(tier as AiTier)).toBe(maxTokens);
  });

  it('AI_MODEL_<TIER> overrides the default', () => {
    vi.stubEnv('AI_MODEL_MONITOR', 'claude-test-model');
    expect(aiModel('monitor')).toBe('claude-test-model');
  });

  it('AI_FORMAT_MODEL still sets the draft model, and the new name wins over it', () => {
    vi.stubEnv('AI_FORMAT_MODEL', 'legacy-model');
    expect(aiModel('draft')).toBe('legacy-model');
    vi.stubEnv('AI_MODEL_DRAFT', 'new-model');
    expect(aiModel('draft')).toBe('new-model');
  });

  it('AI_MAX_TOKENS_<TIER> overrides the default limit', () => {
    vi.stubEnv('AI_MAX_TOKENS_DRAFT', '2000');
    expect(aiMaxTokens('draft')).toBe(2000);
  });

  it('an empty variable counts as unset', () => {
    vi.stubEnv('AI_MODEL_DRAFT', '  ');
    expect(aiModel('draft')).toBe(SONNET);
  });

  it('rejects a token limit that is not a positive whole number', () => {
    vi.stubEnv('AI_MAX_TOKENS_DRAFT', 'lots');
    expect(() => aiMaxTokens('draft')).toThrow('AI_MAX_TOKENS_DRAFT');
    vi.stubEnv('AI_MAX_TOKENS_DRAFT', '0');
    expect(() => aiMaxTokens('draft')).toThrow('AI_MAX_TOKENS_DRAFT');
  });

  it('validateAiConfig passes on the defaults and fails on a bad value', () => {
    expect(() => validateAiConfig()).not.toThrow();
    vi.stubEnv('AI_MAX_TOKENS_MONITOR', '-1');
    expect(() => validateAiConfig()).toThrow('AI_MAX_TOKENS_MONITOR');
  });

  it('importing the system settings does not read the AI variables', async () => {
    vi.stubEnv('AI_MAX_TOKENS_COMPOSE', 'abc');
    vi.resetModules();
    await expect(import('../db/lib/system-settings.js')).resolves.toBeDefined();
  });
});
