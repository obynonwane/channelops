---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-22
branch: feat/dev-146-two-factor
---

# Plan: Two-factor sign-in that works

Two pull requests. The first makes the server side real: the rule that stops people without two-factor when the organisation requires it, the guard that stops them turning it off, the reset for a member who lost their device, and the extra field the web app needs. The second adds what people see: the setup page, the code prompt at sign-in, the Team page reset button, honest wording on the Security page, and the PRD and docs page. Both ship in the same release.

## Execution detail

### Files that change
- `api/src/repositories/users.ts` (modified): `mfaSetupRequired`, `resetTwoFactorRows`, `hasPasswordAccount`.
- `api/src/middleware/org-context.ts` (modified): refuse with 403 `two_factor_setup_required` for the allowed-path rule.
- `api/src/routes/me.ts` (modified): add `twoFactorSetupRequired`.
- `api/src/app.ts` (modified): guard `POST /api/auth/two-factor/disable` while the org requires it.
- `api/src/services/two-factor.ts` (new): `resetTwoFactor` (rows off, sessions ended, audit entry).
- `api/src/routes/team.ts` (modified): `POST /api/team/members/:userId/two-factor/reset`.
- `api/src/routes/security.ts` (modified): refuse to switch on the requirement until the caller has two-factor; new backup-code error text.
- `api/src/__tests__/two-factor-enforcement.test.ts`, `two-factor-reset.test.ts` (new).
- `web/src/app/(app)/settings/security/two-factor/page.tsx` (new), `settings/security/page.tsx`, `lib/api.ts`, `(auth)/sign-in/page.tsx`, `(auth)/security/mfa/page.tsx`, the Team page and the app layout redirect (modified).
- `web/package.json` (modified): `qrcode`.
- `web/src/__tests__/two-factor-setup.test.tsx`, `two-factor-sign-in.test.tsx` (new).
- `SAAS_PRD.md`, `SAAS_PRD.html`, `web/src/app/docs/page.tsx` (modified).

### Order of work
PR 1 (api):
1. Failing tests first: enforcement (org requires, password member without two-factor gets 403; with two-factor, or no password account, or org not requiring, gets through; allowed paths open) and reset (role, self, other org, audit, sessions ended). Verify: both files fail on `main`.
2. Repository functions and the `orgContext` rule, `/api/me` field. Verify: enforcement tests pass; `npm run typecheck`.
3. Disable guard in `app.ts`; the switch refuses until the caller has two-factor; backup-code error text. Verify: tests for each.
4. Reset service and route. Verify: reset tests pass; `TENANT_RLS=on` subset.
5. Whole api suite against the local Postgres container, lint (ceiling 97), format, duplicates. Verify: all exit 0.

PR 2 (web and docs):
6. Failing tests first: setup page flow (password, key shown, first code, backup codes once), sign-in sends a member with two-factor to the code page, Security page wording and disabled-switch case. Verify: fail on `main`.
7. Add `qrcode`; build the setup page; wire `lib/api.ts`. Verify: setup tests pass.
8. Sign-in redirect, app layout redirect on `twoFactorSetupRequired`, Security page wording and status text, Team page reset button with confirm. Verify: web tests, typecheck, lint (ceiling 211), format.
9. PRD, `SAAS_PRD.html` (run `python3 build_prd_html.py`), docs page. Verify: no "not built yet, #482" left; format check.
10. Browser check on a local stack with throwaway data: turn on two-factor, sign out and in with a code, backup code once, org requirement stops a second member, reset frees them. Verify: results in the PR body.

### Pull requests
- PR 1: steps 1–5, gate: CI green and review recorded. Ships nothing visible alone, but the new rule is live once released, so do not release it without PR 2.
- PR 2: steps 6–10, gate: owner reads the new wording, then merge. Plan status `done` in this PR's last commit.

### Risks and mitigations
- Locking everyone out when the requirement is switched on → the switch refuses until the caller has two-factor; reset exists; `/api/me` and sign-out stay open.
- Better Auth route names or answers differ from what the web app expects → step 6 tests use its real response shape; step 10 runs the real flow.
- Rule slows every request (one extra query) → one indexed lookup, only when the org requires it; no query otherwise.
- Release mismatch → PR 1 must not be tagged without PR 2.

### Proof
- Tests: requirements 5, 6 by the enforcement file; 4 by the disable guard test; 7 by the reset file; 1–3, 8, 9 by the web tests and the browser check; 10 by grep for the old notes.
- Manual: step 10.

## Deviations log
- 2026-12-22: the repository functions landed in the new `api/src/repositories/two-factor.ts`, not `users.ts` (the sign-in tables are global, like `auth-accounts.ts`), and they are read on `getOwnerDb()` because the tenant role has no grants on them.
- 2026-12-22: `mfaSetupRequired` always reads `orgs.mfa_required` first, so there is one extra indexed lookup per request, not none when the organisation does not require it. Accepted: one primary-key lookup.
- 2026-12-22: review findings added: an Org Admin cannot reset the owner; the reset runs in one transaction; the disable guard no longer fails open and applies only to password sign-ins; `/api/security/mfa-enforcement` stays open so a stopped owner can switch the requirement off.
- 2026-12-22: the setup page is `web/src/app/two-factor-setup/page.tsx`, outside the `(app)` folder, not `settings/security/two-factor`, so it shows without the app menu while a member is stopped. The app shell sends a stopped member there.
- 2026-12-22: the Security section moved to `web/src/components/TwoFactorSection.tsx` (with `Toggle` and `Section` split out) so the page does not gain lint warnings. The SSO page test mock gained a session call, in its own commit.
