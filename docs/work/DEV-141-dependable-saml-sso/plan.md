---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-22
branch: feat/dev-141-dependable-saml-sso
---

# Plan: Make SAML single sign-on dependable

We first build the automated sign-in test against a real test identity provider, so every later change is proved by it. Then replies become single-use and only accepted when ChannelOps asked for them, certificates are read properly from the provider's metadata, and the setup page gets the "Test connection" step, the expiry warning and plainer wording. It ships as three pull requests so each is small enough to review.

## Execution detail

### Files that change
- `api/migrations/0104_saml_cache_and_test.sql` (new): `saml_cache` table and `sso_configs.sso_tested_at`, with DOWN.
- `api/src/db/schema.ts` (modified): `samlCache` table, `ssoTestedAt` column.
- `api/src/repositories/saml-cache.ts` (new): save, get, remove, consume, save-if-absent, purge expired. Every key starts with the org id.
- `api/src/services/saml-cache-provider.ts` (new): the node-saml cache provider over that repository.
- `api/src/services/saml-certificates.ts` (new): read signing certificates from metadata, join and split PEM lists, read an expiry date.
- `api/src/services/saml-client.ts` (new): builds the SAML client (request check on, replay check on, 10 minute window, all certificates, database cache); one refresh-and-retry on signature failure.
- `api/src/routes/saml.ts` (modified): uses the client service; the callback recognises test requests; refuses unasked replies.
- `api/src/routes/security.ts` (modified): certificates from the service; `serviceProvider`, `certificateExpiresAt`, `testedAt` in `GET /sso`; `POST /sso/test`; "Test the connection first" on `sso-only`; clear `sso_tested_at` on any change.
- `api/src/repositories/sso-configs.ts` (modified): set and clear `ssoTestedAt`.
- `api/src/__tests__/saml-real-idp.test.ts` (new), `saml-cache.test.ts`, `saml-certificates.test.ts`, `sso-test-connection.test.ts` (new); existing SSO tests touched only if a behaviour they pinned changes (own commit).
- `api/package.json` (modified): dev-only `samlify` and `selfsigned`.
- `web/src/app/(app)/settings/security/page.tsx` and `web/src/lib/api.ts` (modified): reply address and identifier with copy, Test connection, expiry warning, SSO-only gate, plain wording, sign-out note. Split into a component file to stay under the file-size ceiling.
- `web/src/__tests__/sso-setup-page.test.tsx` (new).
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified); `deploy/` docs note on `BETTER_AUTH_URL` (modified); `docs/work/DEV-141-dependable-saml-sso/review.md` (new); `docs/work/DEV-129-.../plan.md` migration numbers noted.

### Order of work
1. PR 1, the test first. Add the dev packages. Write `saml-real-idp.test.ts` against today's code: correct sign-in works, wrong key refused, tampered reply refused. Replay and unasked-reply cases are written and expected to fail, committed as their own commit. Verify: `cd api && npx vitest run src/__tests__/saml-real-idp.test.ts` shows only the replay and unasked cases red.
2. Migration 0104 and schema, applied up, down and up on the throwaway database. Verify: `migrate` up/down/up exits 0 on `localhost:5544`.
3. Cache repository and provider with unit tests. Verify: `saml-cache.test.ts` green, covering save-if-absent twice and consume once.
4. SAML client service; switch the login and callback routes to it. The two red cases turn green. Verify: real-IdP test fully green, existing SSO tests green.
5. Lint, typecheck, format, full api suite (also with `TENANT_RLS=on`). Verify: warnings at or below 97 and no jscpd rise.
6. PR 2, certificates. Certificate reader with tests (encryption key ignored, several kept, none refused, expiry read). `PUT /sso` uses it; refresh-and-retry once on signature failure for a saved metadata address. Add a rotation case (old and new certificate) and a refresh case to the real-IdP test. Verify: `saml-certificates.test.ts` and the real-IdP test green.
7. PR 3, test connection and page. `POST /sso/test`, test purpose in the callback, `sso_tested_at` set and cleared, the `sso-only` refusal, `GET /sso` additions. Then the web page changes. Verify: `sso-test-connection.test.ts` and `sso-setup-page.test.tsx` green; page opened in a browser on the local stack (light mode) showing the address, the button, the warning and the disabled switch.
8. Docs: PRD sections and HTML regenerated (`python3 build_prd_html.py`), deploy note, DEV-129 plan note. Plan status goes `in-progress`, then `done` in the last commit.

### Pull requests
- PR 1 (steps 1 to 5): real test IdP, single-use and asked-for replies, migration 0104. Gated by the real-IdP test and CI.
- PR 2 (step 6): certificates and refresh.
- PR 3 (steps 7 and 8): test connection, setup page, docs, plan done. Owner reads the setup page wording before merge, so I will not merge this one myself.

### Risks and mitigations
- Requiring replies to match a request breaks provider-started sign-in -> accepted in the spec; the setup page and PRD say to start from ChannelOps.
- The test identity provider library disagrees with a real vendor -> kept as protocol proof only; the owner's real provider try is the final check.
- Cache table growth -> expired rows are deleted on every save.
- `BETTER_AUTH_URL` not the public https address makes the audience and reply address wrong -> deploy note, and the reply address is shown on the setup page so a mistake is visible.
- Lint warnings rise from new code -> small files and functions; ceilings are not raised.
- Old saved certificates in single-PEM form -> the reader accepts both.

### Proof
- Tests: requirement 1 to 2 by `saml-real-idp.test.ts` and `saml-cache.test.ts`; 3 to 4 by `saml-certificates.test.ts` and the rotation and refresh cases; 5 to 7 by `sso-test-connection.test.ts`; 8 to 9 by `sso-setup-page.test.tsx`; 10 by the existing SSO tests staying green; 11 to 12 by `build_prd_html.py`, lint and jscpd.
- Manual: local stack, set up a test provider through the page, run Test connection, then turn on "SSO only"; expect the switch to refuse before a pass and accept after.

## Deviations log
- 2026-12-22: the first run of the real-provider test showed the sign-in client also demanded a signed reply, not only a signed assertion, so a provider that signs only the assertion (Okta's default) was refused. PR 1 sets `wantAuthnResponseSigned: false` (the assertion must still be signed). Not in the spec; it is a defect the test found and fits requirement 1.
- 2026-12-22: `saml_cache` has row-level security and an `org_id = current_org_id()` policy, and its repository functions take `orgId`, because the tenant tests (`tenant-rls.test.ts`, `repository-org-scope.test.ts`) require both for every table with an `org_id` column. The spec's "no tenant policy" line is superseded. The SAML routes still run on the owner connection, as `sso_configs` does.
- 2026-12-22: starting a sign-in is rate limited like password sign-in (review finding).
- 2026-12-22 (PR 2): `PUT /api/security/sso` refuses metadata that has no signing certificate only when no certificate was also given by hand, so a setup that pastes a certificate keeps working. A reply that fails the signature check triggers one metadata read only when the saved setup has a metadata address; the retry is skipped when the published certificates are the same as the saved ones.
- 2026-12-22 (PR 3): the test marker is a second cache row (`test:<request id>`) rather than a changed value on the request row, so the sign-in library's own bookkeeping is untouched. `PATCH /sso/sso-only` still turns off always. Changing provider settings clears the test and also turns off an SSO only that is already on (review finding: untested settings with password sign-in disabled could lock everyone out); the page says so.
