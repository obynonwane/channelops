import Anthropic from '@anthropic-ai/sdk';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';

export type ViberCategory = 'promotional' | 'transactional';

export type ViberClassification = {
  category: ViberCategory;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
};

const VALID_CATEGORIES: ViberCategory[] = ['promotional', 'transactional'];

const SYSTEM_PROMPT = `You are a message classifier for Viber Business Messages. Classify messages into exactly one of:
- promotional: marketing, offers, promotions, newsletters, product launches, sales
- transactional: order updates, delivery notifications, account alerts, reminders, service notifications, confirmations

Respond with ONLY valid JSON: {"category":"promotional"|"transactional","confidence":"high"|"medium"|"low","reason":"<one sentence>"}`;

const FALLBACK: ViberClassification = {
  category: 'promotional',
  confidence: 'low',
  reason: 'Classification failed — defaulting to promotional.',
};

export async function classifyViberMessage(text: string): Promise<ViberClassification> {
  try {
    const client = new Anthropic({ apiKey: process.env['ANTHROPIC_API_KEY'] });
    const msg = await client.messages.create({
      model: aiModel('inboundClassify'),
      max_tokens: aiMaxTokens('inboundClassify'),
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: text.slice(0, 2000) }],
    });

    const raw = msg.content.find((b) => b.type === 'text')?.text ?? '';
    const parsed = JSON.parse(raw) as { category?: string; confidence?: string; reason?: string };

    if (!VALID_CATEGORIES.includes(parsed.category as ViberCategory)) {
      return FALLBACK;
    }

    return {
      category: parsed.category as ViberCategory,
      confidence: (['high', 'medium', 'low'].includes(parsed.confidence ?? '') ? parsed.confidence : 'low') as
        'high' | 'medium' | 'low',
      reason: parsed.reason ?? '',
    };
  } catch {
    return FALLBACK;
  }
}
