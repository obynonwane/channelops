---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-27
branch: feat/dev-176-email-provider-interface
---

# Plan: Email goes through a provider interface

First the interface and the Resend adapter are built and proved by a shared test suite, with the database change that records which
provider holds a domain. Then the domain screens' server code, the bounce webhook and the worker's sending move onto the interface one
at a time, each leaving the app working. Last, staff get the setting to choose the provider, and the docs and the decision record are
brought up to date. It ships as four pull requests, nothing is released until all are merged, and the whole thing goes out in one
release with api, worker, web and admin together.

## Execution detail

### Files that change
- `api/src/services/email-providers/{provider,registry,resend,smtp,mailtrap,fake}.ts` (new): the interface, the registry, the adapters.
- `api/src/services/mailer.ts` (modified): same public functions, now calls the registry.
- `api/src/services/email-domains.ts` (new): domain logic (register, status, verify, remove) using the domains part.
- `api/src/routes/email-domains.ts`, `api/src/routes/branding.ts` (modified): HTTP only; no provider requests.
- `api/src/routes/email-webhook.ts` (new), `api/src/routes/resend-webhook.ts` (modified to an alias), `api/src/app.ts` (route).
- `api/src/routes/byok.ts` (modified): the key check goes through the Resend adapter.
- `api/src/routes/connectors/email.ts` (modified): record names and the DNS check come from the adapter, not hard-coded.
- `api/src/repositories/email-domains.ts`, `repositories/orgs.ts`, `db/schema.ts` (modified): `provider`, `provider_domain_id`.
- `api/migrations/0125_email_domain_provider.sql` (new).
- `api/src/routes/admin-email-providers.ts` (new), `api/src/services/email-provider-setting.ts` (new): the staff setting, audited.
- `admin/src/app/email-providers/page.tsx` (new), `admin/src/app/layout.tsx` (modified): the page and its menu entry.
- `worker/src/services/email-providers/*` (new), `worker/src/services/mailer.ts`, `worker/src/senders/email.ts` (modified).
- `web/src/lib/api.ts` and the Email domains and Branding pages (modified): the one DNS record shape.
- `tools/fixtures/email-provider-cases.json` (new), and tests listed under Proof.
- `CLAUDE.md`, `SAAS_PRD.md` (+ HTML), `deploy/` notes, each app's `.env.example`, `docs/adr/0036-*.md`, `docs/adr/README.md`.

### Order of work
1. Write the shared cases and the contract suite first (they fail: nothing exists). Verify: `cd api && npx vitest run src/__tests__/email-provider-contract.test.ts` fails for the right reason.
2. Interface, registry, `fake` adapter, then the `resend` adapter (send, domains, events) with the network call replaced. Verify: contract suite passes for `fake` and `resend`.
3. `smtp` and `mailtrap` adapters (send only) lifted out of `mailer.ts`; `mailer.ts` calls the registry. Verify: existing mailer tests pass unchanged.
4. Migration 0125 and the repository fields. Verify: up, down, up on an empty local database; the backfill test.
5. Boundary test that fails on a provider name outside the adapters, starting with an allowlist of the files not yet moved. Verify: it passes with the allowlist and fails when a name is added elsewhere.
6. (PR 2) `services/email-domains.ts`, then `routes/email-domains.ts` and `routes/branding.ts` use it; remove their Resend helpers; one DNS record shape; `connectors/email.ts` takes names from the adapter. Verify: existing `email-domains*.test.ts`, `branding*.test.ts` pass; role-matrix tests pass; allowlist shrinks.
7. (PR 2) Web reads the one record shape, and still accepts the old one for a release. Verify: `cd web && npm run typecheck && npm test`; open Email domains and Branding in a browser and walk add, check and remove with the fake provider.
8. (PR 3) Webhook signature: decode a `whsec_` secret before signing and refuse a timestamp more than five minutes old (found in review of PR 1; the old route did neither), with a test that signs like Resend does. `routes/email-webhook.ts` and the alias; the bounce and complaint events; complaints block the address; byok through the adapter. Verify: `resend-webhook.test.ts` unchanged and passing; new tests for complaint, bad signature (401), unconfigured provider (503); matrix test for the new route.
9. (PR 4) Worker send part and registry; shared cases run in the worker; the sender picks the provider of the chosen domain. Verify: `cd worker && npm test`; the shared cases pass in both apps.
10. (PR 4) Staff setting (service, route, admin page) with audit and a refusal for an unconfigured provider. Verify: route tests; browser walk of the admin page.
11. (PR 4) Allowlist empty; docs: `CLAUDE.md` stack row, PRD domain section and HTML, deploy notes, `.env.example`; ADR 0036 (accepted with this plan); spec "As built"; `review.md`; plan `done`. Verify: `python3 build_prd_html.py`; boundary test with an empty allowlist; all suites, lint (ceilings unchanged), format, duplicates, gitleaks.

### Pull requests
1. **Interface and adapters** (steps 1 to 5): api only; nothing calls the new code yet except `mailer.ts`. Gate: contract suite, migration round trip locally, api tests.
2. **Domain routes and screens** (steps 6 and 7): api and web; browser-checked.
3. **Bounces, complaints and the own key** (step 8): api.
4. **Worker, staff setting and the record** (steps 9 to 11): worker, api, admin; browser-checked; closes the unit.

### Risks and mitigations
- Two copies of the send code drift apart -> shared cases run in both apps, as for the merge-field rule.
- A change in what customers see in the DNS screen -> the Resend adapter returns Resend's own records unchanged; existing tests keep passing before any new ones are added.
- The migration touches a table people use -> additive columns only, backfill in the same file, old column left alone.
- A complaint blocking an address by mistake -> it only blocks when exactly one organisation owns the address, as for bounces; the block list can be edited by the operator as today.
- Running the api tests against a real database -> only the local throwaway Postgres; no rollbacks on the hosted one.
- Nothing runs against a live provider -> the Resend adapter is tested with the network call replaced; a real Resend key is not needed and none is used.

### Proof
- Requirements 1, 2, 14: `email-provider-contract.test.ts` against `fake` and `resend`.
- Requirement 3: `no-provider-names-outside-adapters.test.ts`.
- Requirements 4, 6, 15: existing domain and branding tests, plus a DNS record shape test.
- Requirement 5: migration test (backfill of existing rows) and the up, down, up round trip.
- Requirements 7, 8, 9, 12: `email-provider-choice.test.ts` (domain's provider wins, then the active one, own key goes to Resend, env override).
- Requirements 10, 11: `email-webhook.test.ts` and the unchanged `resend-webhook.test.ts`.
- Requirement 13: `tools/fixtures/email-provider-cases.json` run by api and worker.
- Manual: with the fake provider selected, add a domain, see its records, verify it, send an announcement from it, remove it; open the admin page and change the setting; nothing visible changes in the app. Real Resend and real inbox delivery are not verified.

## Deviations log
- 2026-12-27: `ProviderDomain.status` is the provider's own word (a string), not three fixed words, and `DnsRecord` keeps the fields the screens show today (`record`, `ttl` besides `type`, `name`, `value`, `status`, `priority`; `purpose` optional). Reason: requirement 15 says domain status words and records stay as they are; only `verified` has meaning in the code. `OutgoingEmail.to` may be a list, as the mailer's payload already allows.
- 2026-12-27: the DOWN-and-UP backfill in 0125 copies `resend_domain_id` for every row (nulls included) because the migration checker reads `WHERE ... IS NOT NULL` after an `ADD COLUMN` as a NOT NULL column without a default.

- PR 2: the DNS records keep today's shape, so the web screens needed no change. The email connection screen's guide now comes from the provider (`dnsGuide`), and `providerNameForNewDomains` decides where a new domain is registered.
- 2026-12-27 (PR 3): `resend-webhook.test.ts` was not unchanged: it signs with a fixed 2023 timestamp, which the five-minute window now refuses, so it pins the clock instead (own commit). The two adapter tests that sign events changed the same way. Complaints are stored with a new block-list reason `complaint` (a text column, no migration). The own-key check moved into the Resend adapter as `checkKey`. The api lint ceiling goes from 94 to 92, as the change removes two warnings.
- 2026-12-27 (PR 4): the worker's mailer reads the staff setting only in production with no `EMAIL_PROVIDER`, and loads the settings code on demand so the mailer does not pull the database schema into every test that imports it. A provider chosen by the domain applies in production only; development and tests keep their local sender. Migration 0126 seeds `active_email_provider` (the staff write is an update, as for the payment setting). The release notes go in the PR body, not `deploy/RUNBOOK.md`, which has an owner edit in progress.
