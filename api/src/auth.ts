import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { twoFactor } from 'better-auth/plugins';
import { randomUUID } from 'crypto';
import {
  orgs, users, spaces, spaceMembers,
  baUser, baSession, baAccount, baVerification, baTwoFactor,
} from './db/index.js';
import { getDb } from './database.js';
import { getSystemSetting } from './db/lib/system-settings.js';
import { sendEmail } from './services/mailer.js';
import { passwordResetEmail } from './services/email-templates.js';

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
  const base = email.split('@')[0]!.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return `${base}-${suffix.slice(0, 6)}`;
}

function makeAuth() {
  const secret = process.env['BETTER_AUTH_SECRET'];
  if (!secret) throw new Error('BETTER_AUTH_SECRET is required');

  const db = getDb();

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user:         baUser,
        session:      baSession,
        account:      baAccount,
        verification: baVerification,
        twoFactor:    baTwoFactor,
      },
    }),
    secret,
    baseURL: process.env['BETTER_AUTH_URL'] ?? 'http://localhost:3001',
    basePath: '/api/auth',
    advanced: {
      database: {
        // BA's default generateId produces non-UUID strings; our users.id column
        // is uuid type, so we must generate proper UUIDs here.
        generateId: () => randomUUID(),
      },
    },
    trustedOrigins: [
      process.env['APP_URL'] ?? 'http://localhost:3000',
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
        const appName = process.env['APP_NAME'] ?? 'ChannelOps';
        await sendEmail({
          to: user.email,
          subject: `Reset your ${appName} password`,
          html: passwordResetEmail({ name: user.name, url }),
          text: `Hi ${user.name},\n\nReset your password: ${url}\n\nThis link expires in 1 hour. If you did not request a reset, ignore this email.`,
        }).catch(err => console.error('[password-reset] email failed:', err));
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
          // Bootstrap org + space when a new user signs up.
          // Runs after BA inserts into "user". Our users.id shares the same UUID.
          after: async user => {
            // Skip org bootstrap when accepting an invite — the invite route
            // will create the users row with the correct orgId instead.
            if (consumeInviteAccept(user.email)) return;

            // BA additionalFields arrive as camelCase on the user object
            const userAny = user as Record<string, unknown>;
            const firstName = (typeof userAny['firstName'] === 'string' ? userAny['firstName'] : '') || '';
            const lastName  = (typeof userAny['lastName']  === 'string' ? userAny['lastName']  : '') || '';

            // Fetch settings before opening the transaction so we don't hold
            // two DB connections simultaneously (one for the tx, one for the query).
            const trialDaysStr = await getSystemSetting('trial_duration_days');
            const trialDays = parseInt(trialDaysStr, 10) || 14;

            const bootstrap = async () => db.transaction(async tx => {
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
                id: user.id, // same UUID as BA user
                email: user.email,
                name: user.name,
                firstName,
                lastName,
                orgId: org.id,
                orgRole: 'org_owner',
              });

              const [space] = await tx
                .insert(spaces)
                .values({
                  orgId: org.id,
                  name: 'Default',
                  createdBy: user.id,
                })
                .returning();

              if (!space) throw new Error('failed to create space');

              await tx.insert(spaceMembers).values({
                spaceId: space.id,
                userId: user.id,
                role: 'space_admin',
                addedBy: user.id,
              });
            });

            // Retry up to 3 times with exponential backoff — transient pool
            // exhaustion under load should not silently lose the org bootstrap.
            let lastErr: unknown;
            for (let attempt = 0; attempt < 3; attempt++) {
              try {
                await bootstrap();
                lastErr = undefined;
                break;
              } catch (err) {
                lastErr = err;
                console.error(`[auth:bootstrap] attempt ${attempt + 1} failed for ${user.email}:`, err);
                await new Promise(r => setTimeout(r, 100 * Math.pow(2, attempt)));
              }
            }
            if (lastErr) {
              console.error('[auth:bootstrap] org/space creation failed after 3 attempts for', user.email);
            }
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
