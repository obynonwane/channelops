---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-22
---

# Spec: Two-factor sign-in that works

Members can turn on two-factor sign-in for their own account with an authenticator app and get backup codes. When an Org Owner or Org Admin switches on "required for all members", anyone who signs in with email and password and has not set it up is stopped at a setup page, on their next page load, until they finish. An Org Owner or Org Admin can reset a member who lost their device. No new tables are needed.

## Requirements
1. A signed-in member with an email-and-password account can start setup from Settings → Security: they enter their password, scan a code (or type the setup key) in an authenticator app, and enter the first 6-digit code. Two-factor is on only after that code is accepted.
2. After a successful setup the 10 backup codes are shown once, with a plain warning to save them. "Generate backup codes" on the Security page works for a member who has two-factor on (new codes replace the old ones).
3. Signing in with email and password, for a member who has two-factor on, asks for a code before any page opens. A backup code works once.
4. A member can turn two-factor off from Settings → Security with their password, unless their organisation requires it.
5. With "required for all members" on, an email-and-password member without two-factor gets 403 `two_factor_setup_required` from every API route except sign-out, `/api/me` and the two-factor routes. The web app sends them to the setup page; nothing else opens. This applies to Org Owners and Org Admins too, and starts at their next request (no grace period).
6. Members whose account has no password (Google or company identity provider sign-ins) are not asked to set up two-factor by ChannelOps; the switch text and PRD say so.
7. An Org Owner or Org Admin can reset another member's two-factor from the Team page. The reset turns it off, deletes their secret and backup codes, ends their sessions, and is written to the audit log (`two_factor.reset`). Nobody can reset themselves this way.
8. The org switch says what it does ("Members who sign in with email and password must set up two-factor before they can use ChannelOps. Sign-ins through Google or your company's identity provider follow that provider's own rules.") and the status line reads "Required" / "Optional", not "MFA".
9. Plain language everywhere: "two-factor", "authenticator app", "backup codes".
10. `SAAS_PRD.md` MFA lines and the "not built yet, #482" notes are updated; `web/src/app/docs/page.tsx` stops claiming org- or space-level options that do not exist.

## Design
Better Auth's `twoFactor()` plugin (already installed, tables `two_factor` and `user.two_factor_enabled` exist from migrations 0002 and 0042) does the secret, the code check and the backup codes. The web app calls its routes through `/api/auth/two-factor/enable`, `/verify-totp`, `/verify-backup-code` and `/disable`.

- **Enforcement** is in `orgContext` (api): after the session and user checks, `mfaSetupRequired(db, userId, orgId)` (repository) is true when the org has `mfa_required`, the user has a password account (`account.provider_id = 'credential'`) and `user.two_factor_enabled` is false. Then the request is refused with 403 `{ error: 'Set up two-factor sign-in to continue.', code: 'two_factor_setup_required' }` unless the path is `/api/me`, `/api/auth/*` or `/api/security/two-factor/*`. `/api/me` returns `twoFactorSetupRequired` so the web app can redirect without a failing call.
- **Sign-in** (web): `auth.signIn` reads Better Auth's `twoFactorRedirect` answer and sends the member to the existing code page `(auth)/security/mfa`, which already posts the code and backup-code calls.
- **Turning off** is blocked while the org requires it: a guard on `POST /api/auth/two-factor/disable`, in the same place as the SSO-only guard in `app.ts`, answers 403 "Your organisation requires two-factor sign-in."
- **Reset**: `POST /api/team/members/:userId/two-factor/reset` (route), `resetTwoFactor` (service: deletes the `two_factor` rows, sets `two_factor_enabled` false, revokes the member's sessions, logs the activity), repository functions for the queries. Same role check as other Team actions (Org Owner or Org Admin).
- **Setup page**: `web/src/app/(app)/settings/security/two-factor/page.tsx`. A QR image is drawn from the `otpauth://` link with the small MIT `qrcode` package (new web dependency); the setup key is shown as text beside it.

### Data
No migration. `orgs.mfa_required`, `two_factor` and `user.two_factor_enabled` already exist.

### Interfaces
- `GET /api/me` adds `twoFactorSetupRequired: boolean`.
- `POST /api/team/members/:userId/two-factor/reset` → `{ ok: true }`; 403 for anyone below Org Admin or for yourself; 404 for a person outside the org.
- `POST /api/security/backup-codes/generate` is unchanged; its error text becomes "Turn on two-factor sign-in first."
- New wording on the Security page (requirement 8) and the setup page: "Set up two-factor sign-in", "Scan this code with an authenticator app such as Google Authenticator, 1Password or Authy", "Enter the 6-digit code", "Save these backup codes. Each one works once. You will not see them again."

## Policy check
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Policy                            | Result | Note                                                                    |
+===================================+========+=========================================================================+
| Consistent with SAAS_PRD.md (or   | pass   | PRD says Owner enforces MFA org-wide; this builds it. Docs page claim   |
| the departure is stated)          |        | of space-level enforcement is removed (requirement 10)                  |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Locked stack and accepted ADRs    | pass   | Better Auth two-factor plugin, per CLAUDE.md                            |
| not contradicted, or a new ADR    |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| CLAUDE.md product rules hold      | pass   | "MFA", "TOTP" dropped from the UI                                       |
| (plain language, env gate, UTC,   |        |                                                                         |
| one variant per platform)         |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Layering: routes HTTP only,       | pass   | Reset in service, queries in `repositories/`                            |
| services logic, repositories      |        |                                                                         |
| queries                           |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Migrations have a working DOWN    | n/a    | none                                                                    |
| and replay on an empty database   |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Tenant isolation: no query can    | pass   | Reset checks the target belongs to the caller's org before any change;  |
| return another org's rows         |        | tested                                                                  |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Secrets stay out of code, logs,   | pass   | Secrets stay in Better Auth's table; no new variable; nothing logged    |
| images, telemetry; new env vars   |        |                                                                         |
| in .env.example                   |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| API contract change: api and web  | pass   | `/api/me` field and the 403 code: release together                      |
| released together                 |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| CLAUDE.md, deploy docs and the    | pass   | PRD and docs page (requirement 10)                                      |
| PRD updated in this unit          |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+
| Decision made or changed (write   | no     | Enforcement point and no-grace rule are recorded in this spec           |
| the ADR now)                      |        |                                                                         |
+-----------------------------------+--------+-------------------------------------------------------------------------+

## Flagged concerns
- **No grace period.** Switching the switch on stops members without two-factor at their next page load, including the person who turned it on. Safer for the owner to finish their own setup first; the page tells them so before the switch can be turned on if they have no two-factor themselves (the switch refuses with "Set up your own two-factor first.").
- **New web dependency** `qrcode` (MIT) for the QR image. Alternative: show only the setup key.
- **Lost device with no backup codes and no other admin** (a one-person organisation) cannot be reset by ChannelOps staff from this unit; recovery is a staff action outside the app. Out of scope here, but the owner should know.

## Open questions resolved
- Grace period → none, with the self-protection above.
- Owners and Admins included → yes.
- Lost device → Org Owner or Org Admin reset, audited.
- Authenticator app only → yes (no email or SMS).
- Turning on for yourself when not required → yes.

## Out of scope
- Staff (admin app) two-factor, which is separate.
- Two-factor for Google or company identity provider sign-ins.
- Per-Space requirements.
- Email or SMS codes, hardware keys, remembered devices.
