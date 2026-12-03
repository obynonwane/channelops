import Anthropic from '@anthropic-ai/sdk';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';
import type { WaCategory } from './wa-credits.js';
export type { WaCategory };

export interface WaClassification {
  category: WaCategory;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
}

const VALID_CATEGORIES: WaCategory[] = ['marketing', 'utility', 'authentication'];

export async function classifyWaMessage(text: string): Promise<WaClassification> {
  const client = new Anthropic({ apiKey: process.env['ANTHROPIC_API_KEY'] });

  const systemPrompt = `You classify WhatsApp Business messages into one of three Meta categories:

- marketing: Promotions, offers, announcements, newsletters, product launches, upsells
- utility: Transactional alerts, order updates, appointment reminders, delivery notifications, account status
- authentication: OTPs, verification codes, login confirmations

Respond with JSON only: {"category": "marketing"|"utility"|"authentication", "confidence": "high"|"medium"|"low", "reason": "<one sentence>"}`;

  try {
    const response = await client.messages.create({
      model: aiModel('inboundClassify'),
      max_tokens: aiMaxTokens('inboundClassify'),
      system: systemPrompt,
      messages: [{ role: 'user', content: text.slice(0, 2000) }],
    });

    const raw = response.content[0]?.type === 'text' ? response.content[0].text.trim() : '';
    const parsed = JSON.parse(raw) as { category: unknown; confidence: unknown; reason: unknown };

    if (!VALID_CATEGORIES.includes(parsed.category as WaCategory)) {
      return {
        category: 'marketing',
        confidence: 'low',
        reason: 'Unrecognised category from classifier; defaulting to marketing.',
      };
    }

    return {
      category: parsed.category as WaCategory,
      confidence: (['high', 'medium', 'low'].includes(parsed.confidence as string)
        ? parsed.confidence
        : 'low') as WaClassification['confidence'],
      reason: typeof parsed.reason === 'string' ? parsed.reason : '',
    };
  } catch {
    return {
      category: 'marketing',
      confidence: 'low',
      reason: 'Classifier unavailable; defaulting to marketing (most expensive) for safety.',
    };
  }
}
