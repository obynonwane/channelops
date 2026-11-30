import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { smsRegistrations, orgs } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { pauseTrial } from '../lib/trial-pause.js';
import type { HonoEnv } from '../hono-types.js';

export const smsRegistrationRoute = new Hono<HonoEnv>();

// ─── Helpers ─────────────────────────────────────────────────────────────────

function twilioAuth(): string {
  const sid = process.env['TWILIO_ACCOUNT_SID'] ?? '';
  const token = process.env['TWILIO_AUTH_TOKEN'] ?? '';
  return 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64');
}

function checkTwilioCredentials(): string | null {
  const sid = process.env['TWILIO_ACCOUNT_SID'] ?? '';
  const token = process.env['TWILIO_AUTH_TOKEN'] ?? '';
  if (!sid || !token)
    return 'Twilio credentials not configured. Add TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN to your environment.';
  return null;
}

async function fetchTwilio(path: string, options?: RequestInit) {
  const base = path.startsWith('http') ? path : `https://trusthub.twilio.com/v1${path}`;
  const res = await fetch(base, {
    ...options,
    headers: {
      Authorization: twilioAuth(),
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(options?.headers ?? {}),
    },
  });
  return res;
}

async function twilioJson(
  res: Response,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; message: string }> {
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      (data['message'] as string | undefined) ??
      (data['more_info'] as string | undefined) ??
      `Twilio error ${res.status}`;
    return { ok: false, message: msg };
  }
  return { ok: true, data };
}

// ─── GET /api/sms/registration ───────────────────────────────────────────────

smsRegistrationRoute.get('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const [reg] = await db.select().from(smsRegistrations).where(eq(smsRegistrations.orgId, orgId)).limit(1);
  if (!reg) {
    return c.json({ brandStatus: 'unregistered', campaignStatus: 'unregistered' });
  }
  return c.json(reg);
});

// ─── POST /api/sms/registration/brand ────────────────────────────────────────

const brandSchema = z.object({
  legalName: z.string().min(1),
  ein: z.string().regex(/^\d{2}-\d{7}$/, 'EIN must be in XX-XXXXXXX format'),
  brandType: z.enum(['STANDARD', 'STARTER']).default('STANDARD'),
  vertical: z.string().min(1),
  websiteUrl: z.string().url(),
});

smsRegistrationRoute.post('/brand', orgContext, zValidator('json', brandSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const credErr = checkTwilioCredentials();
  if (credErr) return c.json({ error: credErr }, 503);

  const [org] = await db.select().from(orgs).where(eq(orgs.id, orgId)).limit(1);
  if (!org) return c.json({ error: 'Org not found' }, 404);

  try {
    const params = new URLSearchParams({
      FriendlyName: body.legalName,
      Email: org.slug + '@' + (org.emailDomain ?? 'example.com'),
      PolicySid: process.env['TWILIO_A2P_POLICY_SID'] ?? 'RNdfbf3fae0e1107f8aded0e7cead80bf5',
    });

    const res = await fetchTwilio('/CustomerProfiles', { method: 'POST', body: params.toString() });
    const result = await twilioJson(res);
    if (!result.ok) return c.json({ error: result.message }, 422);

    const brandSid = (result.data['sid'] as string | undefined) ?? null;
    const now = new Date();

    // Pause trial while 10DLC registration is pending
    await pauseTrial(db, orgId, '10dlc_registration_pending').catch(() => {});

    await db
      .insert(smsRegistrations)
      .values({
        orgId,
        brandSid,
        brandStatus: 'pending',
        legalName: body.legalName,
        ein: body.ein,
        brandType: body.brandType,
        vertical: body.vertical,
        websiteUrl: body.websiteUrl,
        brandSubmittedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: smsRegistrations.orgId,
        set: {
          brandSid,
          brandStatus: 'pending',
          legalName: body.legalName,
          ein: body.ein,
          brandType: body.brandType,
          vertical: body.vertical,
          websiteUrl: body.websiteUrl,
          brandSubmittedAt: now,
          updatedAt: now,
        },
      });

    return c.json({ ok: true, brandSid });
  } catch (err) {
    console.error('[sms-registration] /brand error:', err);
    return c.json({ error: 'Failed to submit brand registration. Please try again.' }, 500);
  }
});

// ─── POST /api/sms/registration/brand/check ──────────────────────────────────

smsRegistrationRoute.post('/brand/check', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const credErr = checkTwilioCredentials();
  if (credErr) return c.json({ error: credErr }, 503);

  const [reg] = await db.select().from(smsRegistrations).where(eq(smsRegistrations.orgId, orgId)).limit(1);
  if (!reg?.brandSid) return c.json({ error: 'No brand registration submitted yet' }, 404);

  try {
    const res = await fetchTwilio(`/CustomerProfiles/${reg.brandSid}`);
    const result = await twilioJson(res);
    if (!result.ok) return c.json({ error: result.message }, 422);

    const statusMap: Record<string, string> = {
      draft: 'draft',
      'pending-review': 'pending',
      'in-review': 'pending',
      approved: 'approved',
      rejected: 'failed',
      failed: 'failed',
    };

    const rawStatus = (result.data['status'] as string | undefined) ?? 'pending';
    const brandStatus = statusMap[rawStatus] ?? 'pending';
    const brandFailureReason =
      brandStatus === 'failed'
        ? ((result.data['errors'] as Array<{ message: string }> | undefined)?.[0]?.message ?? 'Registration failed')
        : null;

    await db
      .update(smsRegistrations)
      .set({ brandStatus, brandFailureReason, lastCheckedAt: new Date(), updatedAt: new Date() })
      .where(eq(smsRegistrations.orgId, orgId));

    return c.json({ brandStatus, brandFailureReason });
  } catch (err) {
    console.error('[sms-registration] /brand/check error:', err);
    return c.json({ error: 'Could not check brand status. Please try again.' }, 500);
  }
});

// ─── POST /api/sms/registration/campaign ─────────────────────────────────────

const campaignSchema = z.object({
  useCase: z.string().min(1),
  description: z.string().max(4096),
  sampleMessage1: z.string().min(1),
  sampleMessage2: z.string().min(1),
});

smsRegistrationRoute.post('/campaign', orgContext, zValidator('json', campaignSchema), async (c) => {
  const orgId = c.get('orgId');
  const body = c.req.valid('json');
  const db = getDb();

  const credErr = checkTwilioCredentials();
  if (credErr) return c.json({ error: credErr }, 503);

  const messagingServiceSid = process.env['TWILIO_MESSAGING_SERVICE_SID'] ?? '';
  if (!messagingServiceSid) {
    return c.json({ error: 'TWILIO_MESSAGING_SERVICE_SID not configured' }, 503);
  }

  const [reg] = await db.select().from(smsRegistrations).where(eq(smsRegistrations.orgId, orgId)).limit(1);
  if (!reg?.brandSid) return c.json({ error: 'Complete brand registration first' }, 400);
  if (reg.brandStatus !== 'approved')
    return c.json({ error: 'Brand registration must be approved before submitting a campaign' }, 400);

  try {
    const params = new URLSearchParams({
      BrandRegistrationSid: reg.brandSid,
      Description: body.description,
      MessageFlow: 'Users opt in through our web platform',
      UsAppToPersonUsecase: body.useCase,
      HasEmbeddedLinks: 'false',
      HasEmbeddedPhone: 'false',
    });
    // Twilio requires repeated params for multiple samples (not a JSON array)
    params.append('MessageSamples', body.sampleMessage1);
    params.append('MessageSamples', body.sampleMessage2);

    const url = `https://messaging.twilio.com/v1/Services/${messagingServiceSid}/Compliance/Usa2p`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: twilioAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });

    const result = await twilioJson(res);
    if (!result.ok) return c.json({ error: result.message }, 422);

    const campaignSid = (result.data['sid'] as string | undefined) ?? null;
    const now = new Date();
    await db
      .update(smsRegistrations)
      .set({
        campaignSid,
        campaignStatus: 'pending',
        useCase: body.useCase,
        description: body.description,
        sampleMessage1: body.sampleMessage1,
        sampleMessage2: body.sampleMessage2,
        campaignSubmittedAt: now,
        updatedAt: now,
      })
      .where(eq(smsRegistrations.orgId, orgId));

    return c.json({ ok: true, campaignSid });
  } catch (err) {
    console.error('[sms-registration] /campaign error:', err);
    return c.json({ error: 'Failed to submit campaign registration. Please try again.' }, 500);
  }
});

// ─── POST /api/sms/registration/campaign/check ───────────────────────────────

smsRegistrationRoute.post('/campaign/check', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const credErr = checkTwilioCredentials();
  if (credErr) return c.json({ error: credErr }, 503);

  const [reg] = await db.select().from(smsRegistrations).where(eq(smsRegistrations.orgId, orgId)).limit(1);
  if (!reg?.campaignSid) return c.json({ error: 'No campaign registration submitted yet' }, 404);

  const messagingServiceSid = process.env['TWILIO_MESSAGING_SERVICE_SID'] ?? '';
  if (!messagingServiceSid) {
    return c.json({ error: 'TWILIO_MESSAGING_SERVICE_SID is not configured. Add it to the API environment.' }, 503);
  }

  try {
    const url = `https://messaging.twilio.com/v1/Services/${messagingServiceSid}/Compliance/Usa2p/${reg.campaignSid}`;
    const res = await fetch(url, { headers: { Authorization: twilioAuth() } });
    const result = await twilioJson(res);
    if (!result.ok) return c.json({ error: result.message }, 422);

    const statusMap: Record<string, string> = {
      pending: 'pending',
      approved: 'approved',
      rejected: 'failed',
      failed: 'failed',
    };

    const rawStatus = (result.data['campaign_status'] as string | undefined) ?? 'pending';
    const campaignStatus = statusMap[rawStatus.toLowerCase()] ?? 'pending';
    const campaignFailureReason =
      campaignStatus === 'failed'
        ? ((result.data['errors'] as Array<{ message: string }> | undefined)?.[0]?.message ??
          'Campaign registration failed')
        : null;

    await db
      .update(smsRegistrations)
      .set({ campaignStatus, campaignFailureReason, lastCheckedAt: new Date(), updatedAt: new Date() })
      .where(eq(smsRegistrations.orgId, orgId));

    return c.json({ campaignStatus, campaignFailureReason });
  } catch (err) {
    console.error('[sms-registration] /campaign/check error:', err);
    return c.json({ error: 'Could not check campaign status. Please try again.' }, 500);
  }
});
