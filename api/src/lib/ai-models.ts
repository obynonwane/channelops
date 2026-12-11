import { z } from 'zod';

const HAIKU = 'claude-haiku-4-5-20251001';
const SONNET = 'claude-sonnet-4-6';

// The one place a model ID or a default token limit is written. Call sites name a tier, not a model.
const TIERS = {
  compose: { model: SONNET, maxTokens: 2048 },
  classify: { model: HAIKU, maxTokens: 256 },
  moderate: { model: HAIKU, maxTokens: 128 },
  inboundClassify: { model: HAIKU, maxTokens: 128 },
  monitor: { model: HAIKU, maxTokens: 100 },
  replyDraft: { model: HAIKU, maxTokens: 300 },
  translate: { model: HAIKU, maxTokens: 2048 },
  review: { model: HAIKU, maxTokens: 512 },
  chat: { model: HAIKU, maxTokens: 1024 },
  assist: { model: HAIKU, maxTokens: 1024 },
  ask: { model: HAIKU, maxTokens: 512 },
} as const;

export type AiTier = keyof typeof TIERS;

// Variables that predate AI_MODEL_<TIER>; they still work so existing deployments keep their setting.
const LEGACY_MODEL_ENV: Partial<Record<AiTier, string>> = {
  review: 'AI_REVIEW_MODEL',
  chat: 'AI_CHAT_MODEL',
  assist: 'AI_HAIKU_MODEL',
  ask: 'AI_ASK_MODEL',
};

const modelSchema = z.string().trim().min(1);
const maxTokensSchema = z.coerce.number().int().positive();

function envSuffix(tier: AiTier): string {
  return tier.replace(/([A-Z])/g, '_$1').toUpperCase();
}

function fromEnv(names: Array<string | undefined>): { name: string; value: string } | undefined {
  for (const name of names) {
    const value = name ? process.env[name] : undefined;
    if (name && value !== undefined && value.trim() !== '') return { name, value };
  }
  return undefined;
}

export function aiModel(tier: AiTier): string {
  const found = fromEnv([`AI_MODEL_${envSuffix(tier)}`, LEGACY_MODEL_ENV[tier]]);
  if (!found) return TIERS[tier].model;
  const parsed = modelSchema.safeParse(found.value);
  if (!parsed.success) throw new Error(`${found.name} must be a model name`);
  return parsed.data;
}

/** The price class of a tier in the credit rates: the writing tiers run on the larger model. */
export function aiRateClass(tier: AiTier): 'sonnet' | 'haiku' {
  return TIERS[tier].model === SONNET ? 'sonnet' : 'haiku';
}

export function aiMaxTokens(tier: AiTier): number {
  const found = fromEnv([`AI_MAX_TOKENS_${envSuffix(tier)}`]);
  if (!found) return TIERS[tier].maxTokens;
  const parsed = maxTokensSchema.safeParse(found.value);
  if (!parsed.success) throw new Error(`${found.name} must be a positive whole number`);
  return parsed.data;
}

// Called at startup so a mistyped value stops the boot instead of failing on the first request.
export function validateAiConfig(): void {
  for (const tier of Object.keys(TIERS) as AiTier[]) {
    aiModel(tier);
    aiMaxTokens(tier);
  }
}
