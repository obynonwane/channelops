const HAIKU = 'claude-haiku-4-5-20251001';
const SONNET = 'claude-sonnet-4-6';

// The one place a model ID or a default token limit is written. Call sites name a tier, not a model.
const TIERS = {
  compose: { model: SONNET, maxTokens: 2048 },
  classify: { model: HAIKU, maxTokens: 256 },
  monitor: { model: HAIKU, maxTokens: 100 },
  draft: { model: SONNET, maxTokens: 1024 },
} as const;

export type AiTier = keyof typeof TIERS;

// Variables that predate AI_MODEL_<TIER>; they still work so existing deployments keep their setting.
const LEGACY_MODEL_ENV: Partial<Record<AiTier, string>> = {
  draft: 'AI_FORMAT_MODEL',
};

function envSuffix(tier: AiTier): string {
  return tier.replace(/([A-Z])/g, '_$1').toUpperCase();
}

function fromEnv(names: Array<string | undefined>): { name: string; value: string } | undefined {
  for (const name of names) {
    const value = name ? process.env[name] : undefined;
    if (name && value !== undefined && value.trim() !== '') return { name, value: value.trim() };
  }
  return undefined;
}

export function aiModel(tier: AiTier): string {
  const found = fromEnv([`AI_MODEL_${envSuffix(tier)}`, LEGACY_MODEL_ENV[tier]]);
  return found ? found.value : TIERS[tier].model;
}

/** Which price list row an AI call is charged at: the model family of the tier, not the model an admin chose. */
export function aiRateClass(tier: AiTier): 'sonnet' | 'haiku' {
  return TIERS[tier].model === SONNET ? 'sonnet' : 'haiku';
}

export function aiMaxTokens(tier: AiTier): number {
  const found = fromEnv([`AI_MAX_TOKENS_${envSuffix(tier)}`]);
  if (!found) return TIERS[tier].maxTokens;
  const value = Number(found.value);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${found.name} must be a positive whole number`);
  return value;
}

// Called at startup so a mistyped value stops the boot instead of failing on the first request.
export function validateAiConfig(): void {
  for (const tier of Object.keys(TIERS) as AiTier[]) {
    aiModel(tier);
    aiMaxTokens(tier);
  }
}
