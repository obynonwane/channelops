import Anthropic from '@anthropic-ai/sdk';
import { eq } from 'drizzle-orm';
import { createDb, agentTriggerRules, announcements, users, spaceMembers } from '../db/index.js';
import { withAiCredits } from '../lib/ai-credits.js';
import { aiMaxTokens, aiModel } from '../lib/ai-models.js';
import { notifyOrgAdmins } from '../lib/notify-org.js';
import { webAppUrl } from '../lib/web-app-url.js';

export type AutopilotDraftJob = {
  triggerId: string;
  payload: unknown;
};

export async function processAutopilotDraft(data: AutopilotDraftJob): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const { triggerId, payload } = data;

  const trigger = await db.query.agentTriggerRules.findFirst({
    where: eq(agentTriggerRules.id, triggerId),
  });
  if (!trigger) throw new Error(`Trigger ${triggerId} not found`);

  // Find a space admin to be the system author
  const spaceAdmin = await db.query.spaceMembers.findFirst({
    where: eq(spaceMembers.spaceId, trigger.spaceId),
    columns: { userId: true },
  });

  // Fall back to first org user if no space member found
  let createdById: string | undefined = spaceAdmin?.userId;
  if (!createdById) {
    const orgUser = await db.query.users.findFirst({
      where: eq(users.orgId, trigger.orgId),
      columns: { id: true },
    });
    createdById = orgUser?.id;
  }
  if (!createdById) throw new Error(`No user found for org ${trigger.orgId} to author draft`);

  // Generate draft text via Claude
  if (!process.env['ANTHROPIC_API_KEY']) {
    throw new Error(
      'ANTHROPIC_API_KEY is not set — autopilot draft generation requires an Anthropic API key in the worker environment.',
    );
  }
  const client = new Anthropic();
  const appName = process.env['APP_NAME'] ?? 'ChannelOps';

  // The draft is saved inside the charged call, so a failure after the model answered gives the credits back.
  const announcement = await withAiCredits(db, trigger.orgId, 'draft', async () => {
    const response = await client.messages.create({
      model: aiModel('draft'),
      max_tokens: aiMaxTokens('draft'),
      system: `You are a communication assistant for ${appName}, a B2B communication platform.
Generate a clear, professional announcement based on the event data provided.
Write it as if it will be sent to business partners. Keep it concise (under 200 words).
Return ONLY the announcement text with no preamble, no "here is the announcement" framing.`,
      messages: [
        {
          role: 'user',
          content: `Event source: ${trigger.source}\nEvent data:\n${JSON.stringify(payload, null, 2)}\n\nGenerate the announcement text.`,
        },
      ],
    });

    const text = response.content[0]?.type === 'text' ? response.content[0].text.trim() : '';
    if (!text) throw new Error('Claude returned empty draft');

    // Mark announcement with [Agent] prefix in title so operators can spot it
    const [created] = await db
      .insert(announcements)
      .values({
        orgId: trigger.orgId,
        spaceId: trigger.spaceId,
        title: `[Agent] ${trigger.name}`,
        source: text,
        status: trigger.autoApprove ? 'draft' : 'draft',
        createdBy: createdById,
      })
      .returning();

    if (!created) throw new Error('Failed to create draft announcement');
    return created;
  });

  // Update trigger lastFiredAt
  await db.update(agentTriggerRules).set({ lastFiredAt: new Date() }).where(eq(agentTriggerRules.id, triggerId));

  const appUrl = webAppUrl();
  await notifyOrgAdmins(
    trigger.orgId,
    `[Agent draft] ${trigger.name}`,
    `An automated agent trigger created a draft announcement based on a ${trigger.source} event.\n\nReview and send it: ${appUrl}/announcements/${announcement.id}`,
  ).catch(() => {});
}
