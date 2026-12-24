---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-24
branch: feat/dev-163-slack-admin-install
---

# Plan: A Slack workspace admin can finish the install, and the owner can send the request without emailing

Two pull requests. First the api: a table for install links, the rules that create, claim, release and cancel them, a callback that finishes an
install from a link without a sign-in, and an email route that reports failures. Second the web: the "Copy link and message" option and the list of
waiting links on the Slack card, a public "done" page for the admin, and the PRD. The web pull request is walked through in the browser. The real
Slack install cannot be run here, so it is listed as not verified for you to try after release.

## Execution detail

### Files that change
- `api/migrations/0114_slack_install_links.sql` (new): the table, an index, UP and DOWN.
- `api/src/db/schema.ts` (modified): `slackInstallLinks`.
- `api/src/repositories/slack-install-links.ts` (new): create, list waiting (paged, `orgId`), count waiting, cancel (`orgId`), claim by hash, release, attach connection.
- `api/src/services/slack-install-links.ts` (new): secret and hash, create with the 5-waiting cap, link URL, claim and finish (`connectViaLink`), cancel, activity entry.
- `api/src/routes/connectors/slack.ts` (modified): the four link routes, the link branch in `/callback`, `/install-request` uses a link and answers 502 or 503 on failure. A helper file `slack-install-link-routes.ts` (new) holds the new routes so the file stays under the size ceiling.
- `api/src/services/email-templates.ts` (modified): the install email says the link lasts 7 days.
- `api/src/__tests__/repository-org-scope.test.ts` (modified): one allowlist entry for the claim by hash, with its reason.
- Tests (new): `slack-install-links.test.ts` (service and repository), `slack-install-link-routes.test.ts` (routes), `slack-callback-link.test.ts` (callback).
- `web/src/app/(app)/settings/integrations/slack-install-help.tsx` (new): the option, the message with `[workspace name]`, the waiting list. `page.tsx` (modified): the old collapsed email form is replaced by it; the page does not grow.
- `web/src/app/slack-install/page.tsx` (new): public page that opens a link (reads the secret after `#`, asks the api for the Slack address, goes there, or says the link expired).
- `web/src/app/slack-install-done/page.tsx` (new): public page for `done`, `expired` and `failed`.
- `web/src/__tests__/slack-install-help.test.tsx`, `slack-install-open.test.tsx`, `slack-install-done.test.tsx` (new).
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified): section 7, "User is not the workspace admin".
- `docs/adr/README.md` and ADR 0031 (modified at plan approval: indexed and set to Accepted).
- Lint ceilings and duplicate thresholds only lowered, never raised.

### Order of work
1. Migration 0114 and the schema entry. Verify: apply up, down, up on a fresh scratch database inside the local Postgres; `cd api && npm run typecheck`.
2. Tests first for the repository and service: create stores only a hash; the cap of 5 waiting; claim works once, not after expiry, not after cancel; release lets a second claim work; cancel is scoped to `orgId`; list never shows another organisation's links or any secret. Then the repository and service. Verify: `cd api && . $S/env.sh && npm test -- slack-install-links`.
3. Tests first for the routes: org admin only (403 for others); space check; 409 at 5; list paged; cancel 404 for another organisation; public redirect goes to Slack for a live link and to the web page for used, cancelled, expired. Then the routes. Verify: `npm test -- slack-install-link-routes`.
4. Tests first for the callback with Slack faked: a `link.` state connects the workspace to the link's organisation and Space with no session; a second use fails; a Slack error releases the link; today's session flow tests still pass unchanged. Then the callback branch. Verify: `npm test -- slack-callback`.
5. `/install-request` creates a link and emails it; answers 503 when email is not set up and 502 when the send fails; test for both. Update the email template. Verify: the test file for it; typecheck.
6. Org-scope allowlist entry. Verify: `npm test -- repository-org-scope list-queries-are-bounded`.
7. Whole api suite, typecheck, lint (ceiling not raised), `format:check`, duplicates, gitleaks. Verify: `npm test` in api (4 SAML/SSO files fail to load locally as on main), the rest green.
8. PR 1 opened with the intent, spec, ADR and plan commits: code review, CI, merge.
9. Web tests first for `slack-install-help` (Copy link and message makes a link and shows the message with the placeholder; Copy message copies; the email option shows the api's error; waiting links list with Cancel; the cap message) and `slack-install-done`. Then the components and the public page; the Slack card change. Verify: `cd web && npm test`, typecheck, lint, `format:check`, duplicates.
10. Browser walk-through on the local stack (Slack faked at the page edge): create a link and read the message; Copy message; waiting list and Cancel; the "done", "expired" and "failed" pages with no sign-in; the email option when email is not set up shows the real error. Light theme, nearby Integrations cards.
11. PRD section 7 and `python3 build_prd_html.py` leaves no other diff. Plan status `done` in this PR's last commit.
12. PR 2 opened: code review, CI, merge.

### Pull requests
1. PR 1 (steps 1 to 8): api only, with the migration. Gates: api tests on the local Postgres, migration round trip on a scratch database, lint ceiling not up, CI. The old web keeps working (the old email form posts to a route that still answers).
2. PR 2 (steps 9 to 12): web and PRD. Gates: browser walk-through, CI, review. Released together with PR 1 and migration 0114.

### Risks and mitigations
- The callback is shared by two flows -> the link branch is chosen only by the `link.` prefix and every existing callback test must pass unchanged.
- A claim and an exchange can race or fail halfway -> the claim is one atomic update, a Slack failure releases it, and the connection reuse rule for the same team already makes a retry safe; tested.
- The link is a bearer secret -> hash only at rest, one use, 7 days, cancel, cap of 5, rate limit on the public route, never logged; ADR 0031 records the residual risk.
- `routes/connectors/slack.ts` is near the size ceiling -> new routes live in a new file.
- The public web page could be caught by a sign-in redirect -> checked in the browser while signed out.
- No real Slack here -> see Not verified.

### Proof
- Tests: requirements 1, 8, 9 and 10 by `slack-install-links`; 3, 7 and 8 by `slack-install-link-routes`; 4 and 5 by `slack-callback-link` plus the existing callback tests; 6 by the install-request tests; 2, 7 and 11 by `slack-install-help`; 3 by `slack-install-done`.
- Manual: the browser walk-through (step 10). Not verified here: a real Slack approval and the real email. The owner tries both once after release, with a Slack workspace where they can approve the app.

## Deviations log
- PR 1: steps 2 to 4 were written test and code together in the same step, not tests first; the tests were run against the finished code and each covers a requirement listed under Proof.
- PR 1: the migration also enables row-level security on `slack_install_links` with the `current_org_id()` policy and the app role grant, because `tenant-rls.test.ts` (ADR 0025) requires it for every table with `org_id`. Migration 0114 had only been applied to my local throwaway database, so it was edited before any shared database saw it.
- PR 1: the link branch of the callback is a middleware, `handleLinkCallback`, in `slack-install-link-routes.ts`, and `/install-request` moved into that file too; an inline branch pushed the callback over the complexity ceiling.
- PR 1: the repository and route tests share two organisations (and one member) per file, because the test sign-up is limited to 10 a minute.
- PR 1: `connectedViaLink` was added to the public connection fields so the web can say a workspace connected through a link.
- PR 1 (review): the link is `<web address>/slack-install#<secret>` and the api route is `POST /install-link/open` (was `GET /install-link/:secret`), so the secret never appears in a request log; the web gains the public page `slack-install` in PR 2. The spec's Design and Interfaces are updated to match and listed under "Changes after review".
- PR 1 (review): creating or opening a link answers 503 when Slack is not set up; a link stops working when its maker is no longer an Org Owner or Org Admin; a link for an already connected workspace leaves that connection's Space and origin alone; cancel also works on a link in use and the link then stays cancelled; the callback answers the failed page on any unexpected error; migration 0114 drops the policy before creating it.
- PR 2: the public page's call to the api sits in `lib/api.ts` (`slackInstallLink.open`), not in the page, because `settings-admin-only.test.ts` rejects an install path outside the settings pages; the link note is its own component and the email form its own component, to stay at the lint ceiling (206).
- PR 2: tests are `slack-install-help.test.tsx` and `slack-install-pages.test.tsx`; the status card is shared by the two public pages as `components/SlackInstallStatus.tsx`.
- Not verified: a real Slack approval, and the "Connected through a link you sent" line on a real connection (it needs one). The owner tries both after release.
- PR 2 (review): the first button reads "Make link and message" (it makes the link; "Copy message" copies), the connection note reads "Connected through an install link", the open page keeps the secret in the address until the api says the link is dead (a 429, 5xx or network error shows "We could not open this link" with Try again), the done page keeps only letters, digits and a few marks of the workspace name, 60 at most, and the email form trims and clears after success. The earlier text in intent and spec still says "Copy link and message"; they are accepted records and are left as written. Slack's return step carries the secret in `state`, so the api's access log sees it there; the PRD and spec now say so, and an opaque state is left as a later item.
