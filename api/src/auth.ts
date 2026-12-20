import { eq } from 'drizzle-orm';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { twoFactor } from 'better-auth/plugins';
import { randomUUID } from 'crypto';
import {
  orgs,
  users,
  spaces,
  spaceMembers,
  baUser,
  baSession,
  baAccount,
  baVerification,
  baTwoFactor,
} from './db/index.js';
import { getDb } from './database.js';
import { getAppName, getLogoUrl, getSystemSetting } from './db/lib/system-settings.js';
import { sendEmail } from './services/mailer.js';
import { passwordResetEmail, welcomeEmail, verificationEmail } from './services/email-templates.js';
import { webAppUrl } from './lib/web-url.js';
import { startSeatAllowance } from './services/allowance.js';

// Emails registered here skip the org-bootstrap hook.
// The invite-accept route sets this before calling signUpEmail.
const pendingInviteAccepts = new Set<string>();

export function markInviteAccept(email: string): void {
  pendingInviteAccepts.add(email.toLowerCase());
}

export function consumeInviteAccept(email: string): boolean {
  const key = email.toLowerCase();
  if (pendingInviteAccepts.has(key)) {
    pendingInviteAccepts.delete(key);
    return true;
  }
  return false;
}

function slugify(email: string, suffix: string): string {
  const base = email
    .split('@')[0]!
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  return `${base}-${suffix.slice(0, 6)}`;
}

// Called from the sign-up interceptor in app.ts (synchronously, before the
// HTTP response is returned) AND as a fallback from the BA after-hook (for
// social-auth sign-ups that bypass the interceptor).
// Guards against double-runs: if the users row already exists, skip.
export async function bootstrapNewUser(
  user: { id: string; email: string; name: string },
  firstName: string,
  lastName: string,
): Promise<void> {
  const db = getDb();

  const existing = await db.query.users.findFirst({ where: eq(users.id, user.id) });
  if (existing) return;

  const trialDaysStr = await getSystemSetting('trial_duration_days');
  const trialDays = parseInt(trialDaysStr, 10) || 14;

  const run = async () => {
    await db.transaction(async (tx) => {
      const trialEndsAt = new Date();
      trialEndsAt.setDate(trialEndsAt.getDate() + trialDays);

      const displayName = firstName || user.name;
      const [org] = await tx
        .insert(orgs)
        .values({
          slug: slugify(user.email, user.id),
          name: `${displayName}'s workspace`,
          trialEndsAt,
        })
        .returning();

      if (!org) throw new Error('failed to create org');

      await tx.insert(users).values({
        id: user.id,
        email: user.email,
        name: user.name,
        firstName,
        lastName,
        orgId: org.id,
        orgRole: 'org_owner',
      });

      const [space] = await tx
        .insert(spaces)
        .values({ orgId: org.id, name: 'Default', createdBy: user.id })
        .returning();

      if (!space) throw new Error('failed to create space');

      await tx.insert(spaceMembers).values({
        spaceId: space.id,
        userId: user.id,
        role: 'space_admin',
        addedBy: user.id,
      });
    });

    // Verify the row is visible after commit. Under Supabase's PgBouncer,
    // COMMIT can silently fail on a bad connection; treating missing-after-commit
    // as a retriable error surfaces this case so the retry loop catches it.
    const committed = await db.query.users.findFirst({ where: eq(users.id, user.id) });
    if (!committed) throw new Error('[auth:bootstrap] commit appeared to succeed but row not found — retrying');
    if (committed.orgId) await startSeatAllowance(db, committed.orgId, user.id);
  };

  let succeeded = false;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await run();
      succeeded = true;
      break;
    } catch (err) {
      lastErr = err;
      console.error(`[auth:bootstrap] attempt ${attempt + 1} failed for ${user.email}:`, err);
      await new Promise((r) => setTimeout(r, 100 * Math.pow(2, attempt)));
    }
  }

  if (!succeeded) {
    console.error('[auth:bootstrap] org/space creation failed after 3 attempts for', user.email, lastErr);
    return;
  }

  // Fire welcome email after confirmed successful bootstrap (non-blocking).
  const dashboardUrl = `${webAppUrl('https://app.channelops.io')}/dashboard`;
  const displayName = firstName || user.name.split(' ')[0] || 'there';
  Promise.all([getAppName(), getLogoUrl()])
    .then(([an, logo]) =>
      sendEmail({
        to: user.email,
        subject: `Welcome to ${an}!`,
        html: welcomeEmail({ name: displayName, dashboardUrl, appName: an, logoUrl: logo }),
        text: `Hi ${displayName},\n\nYour workspace is ready. Open the dashboard at ${dashboardUrl}\n\nCheck your inbox for a separate email to verify your address.`,
      }),
    )
    .catch((err) => console.error('[auth:bootstrap] welcome email failed:', err));
}

function makeAuth() {
  const secret = process.env['BETTER_AUTH_SECRET'];
  if (!secret) throw new Error('BETTER_AUTH_SECRET is required');

  const db = getDb();

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: baUser,
        session: baSession,
        account: baAccount,
        verification: baVerification,
        twoFactor: baTwoFactor,
      },
    }),
    secret,
    baseURL: process.env['BETTER_AUTH_URL'] ?? 'http://localhost:3001',
    basePath: '/api/auth',
    advanced: {
      // Behind a reverse proxy (nginx) set AUTH_IP_HEADER=x-forwarded-for so Better Auth rate-limits
      // per client IP instead of one shared bucket. Only trust a header the proxy overwrites.
      ...(process.env['AUTH_IP_HEADER']
        ? { ipAddress: { ipAddressHeaders: [process.env['AUTH_IP_HEADER'].toLowerCase()] } }
        : {}),
      database: {
        // BA's default generateId produces non-UUID strings; our users.id column
        // is uuid type, so we must generate proper UUIDs here.
        generateId: () => randomUUID(),
      },
    },
    trustedOrigins: [
      process.env['APP_URL'] ?? 'http://localhost:3000',
      webAppUrl(),
      'http://localhost:3000',
      'http://localhost:3001',
    ],

    user: {
      additionalFields: {
        firstName: {
          type: 'string' as const,
          required: false,
          defaultValue: '',
          input: true,
        },
        lastName: {
          type: 'string' as const,
          required: false,
          defaultValue: '',
          input: true,
        },
      },
    },

    emailAndPassword: {
      enabled: true,
      sendResetPassword: async ({ user, url }) => {
        const [an, logo] = await Promise.all([getAppName(), getLogoUrl()]);
        await sendEmail({
          to: user.email,
          subject: `Reset your ${an} password`,
          html: passwordResetEmail({ name: user.name, url, appName: an, ...(logo && { logoUrl: logo }) }),
          text: `Hi ${user.name},\n\nReset your password: ${url}\n\nThis link expires in 1 hour. If you did not request a reset, ignore this email.`,
        }).catch((err) => console.error('[password-reset] email failed:', err));
      },
    },

    emailVerification: {
      // requireEmailVerification: true blocks sign-in until verified.
      // Set to false so the dashboard is immediately accessible during development;
      // flip to true (or use env var REQUIRE_EMAIL_VERIFICATION=true) for production.
      requireEmailVerification: process.env['REQUIRE_EMAIL_VERIFICATION'] === 'true',
      sendVerificationEmail: async ({ user, url }) => {
        const [an, logo] = await Promise.all([getAppName(), getLogoUrl()]);
        await sendEmail({
          to: user.email,
          subject: `Confirm your ${an} email address`,
          html: verificationEmail({ name: user.name, url, appName: an, ...(logo && { logoUrl: logo }) }),
          text: `Hi ${user.name},\n\nVerify your email address:\n${url}\n\nThis link expires in 24 hours. If you didn't create an account, ignore this email.`,
        }).catch((err) => console.error('[auth:verification] email failed:', err));
      },
    },

    // Social OAuth providers — credentials come from env vars.
    // Missing credentials = provider silently disabled (safe for dev).
    socialProviders: {
      ...(process.env['GOOGLE_CLIENT_ID'] && process.env['GOOGLE_CLIENT_SECRET']
        ? {
            google: {
              clientId: process.env['GOOGLE_CLIENT_ID'],
              clientSecret: process.env['GOOGLE_CLIENT_SECRET'],
            },
          }
        : {}),
      ...(process.env['MICROSOFT_CLIENT_ID'] && process.env['MICROSOFT_CLIENT_SECRET']
        ? {
            microsoftEntraId: {
              clientId: process.env['MICROSOFT_CLIENT_ID'],
              clientSecret: process.env['MICROSOFT_CLIENT_SECRET'],
              tenantId: process.env['MICROSOFT_TENANT_ID'] ?? 'common',
            },
          }
        : {}),
    },

    plugins: [
      twoFactor({
        issuer: process.env['APP_NAME'] ?? 'ChannelOps',
        twoFactorPage: '/security/mfa',
        backupCodes: {
          amount: 10,
          length: 10,
        },
      }),
    ],

    databaseHooks: {
      user: {
        create: {
          // Fallback bootstrap for social-auth sign-ups (Google, Microsoft) that
          // bypass the /api/auth/sign-up/email interceptor in app.ts. For email
          // sign-ups, the interceptor calls bootstrapNewUser() synchronously
          // before returning the response, so this hook is a no-op (the users
          // row already exists and bootstrapNewUser guards against double-runs).
          after: async (user) => {
            if (consumeInviteAccept(user.email)) return;
            const userAny = user as Record<string, unknown>;
            const firstName = (typeof userAny['firstName'] === 'string' ? userAny['firstName'] : '') || '';
            const lastName = (typeof userAny['lastName'] === 'string' ? userAny['lastName'] : '') || '';
            await bootstrapNewUser({ id: user.id, email: user.email, name: user.name }, firstName, lastName).catch(
              (err) => console.error('[auth:bootstrap] hook fallback failed:', err),
            );
          },
        },
      },
    },
  });
}

type Auth = ReturnType<typeof makeAuth>;

let _auth: Auth | undefined;

export function getAuth(): Auth {
  if (!_auth) _auth = makeAuth();
  return _auth;
}
