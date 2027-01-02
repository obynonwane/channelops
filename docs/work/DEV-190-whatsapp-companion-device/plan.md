---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: claude
created: 2027-01-01
branch: feat/dev-190-whatsapp-companion-device
---

# Plan: Connect WhatsApp by linking a phone as a companion device

This plan builds the method in five pull requests, each safe to merge because the method stays off unless a deploy setting and
a staff setting are both on. First the foundation: storage, limits and the engine interface, with a fake engine. Then the
controlled sending, then the real WhatsApp engine in its own process, then the operator screens, then the staff screens. The
official route is not touched. Nothing is switched on for any customer until the owner turns it on.

## Execution detail

### Files that change

- `docs/adr/0043-...md` (new): the decision. Proposed now; Accepted when the plan is approved, and added to the index then.
- `api/migrations/0147_whatsapp_linked.sql` (new): four tables and the seeded `wal_` settings, with a DOWN. The number is the
  next free one on the day, because DEV-189 may add a migration first.
- `api/src/db/schema.ts`, `worker/src/db/schema.ts` (modified): the four tables.
- `worker/src/lib/whatsapp-linked/` (new): `keys.ts` (Redis key builders), `engine.ts` (the interface and event types),
  `fake-engine.ts` (tests), `baileys-engine.ts` (the only file that imports Baileys), `auth-state.ts` (encrypted Redis and
  PostgreSQL store), `limits.ts` (lock, burst window, daily cap, quiet hours, breaker), `settings.ts` (reads the staff settings),
  `targets.ts` (filters to what the account may post in), `events.ts` (normalises and handles `LinkedEvent`), `reminder.ts` (the
  inactivity check).
- `worker/src/whatsapp-linked.ts` (new): the process entry point.
- `worker/src/processors/whatsapp-linked-send.ts` (new): the `wal-send` job.
- `worker/src/processors/channel-dispatch.ts`, `worker/src/processors/correction.ts` (modified): hand linked sends to the queue;
  quote the original on a correction sent as a new message.
- `worker/package.json` (modified): the pinned Baileys dependency, the `dev:whatsapp-linked` script, the lint ceiling only ever
  lowered. `worker/eslint.config.mjs` (modified): the rule that only `baileys-engine.ts` may import Baileys.
- `api/src/routes/connectors/whatsapp-linked.ts`, `api/src/services/whatsapp-linked.ts`,
  `api/src/repositories/whatsapp-linked.ts` (new): the routes in the spec, the logic, the queries.
- `api/src/routes/admin-whatsapp-linked.ts` and its repository under `repositories/admin/` (new): staff settings, overrides, proxy,
  pause and unlink.
- `web/src/app/(app)/settings/integrations/` (modified): the method choice, the risk notice, the QR or code screen, the target
  picker, the status card. `web/src/lib/api.ts` (modified).
- `admin/src/app/whatsapp-link/` (new): settings and linked numbers.
- `api/.env.example`, `worker/.env.example` (modified): `WHATSAPP_LINKED_ENABLED`, `ALLOWED_TEST_JIDS`.
- `deploy/docker-compose.cloud.yml`, `deploy/ansible/roles/app/` (modified) and `deploy/whatsapp-linked-local.md` (new): the
  container, its limits and the local guide.
- `SAAS_PRD.md` §5.5 and §8, `SAAS_PRD.html`, `CLAUDE.md` data model line (modified).
- Tests: `worker/src/__tests__/whatsapp-linked-*.test.ts` (auth state, limits, send, events, targets, reminder),
  `api/src/__tests__/whatsapp-linked.test.ts`, `api/src/__tests__/whatsapp-linked-role-matrix.test.ts`, web component tests, and
  an admin typecheck.

### Order of work

PR 1 (foundation)

1. Confirm the library on the day: `npm view @whiskeysockets/baileys license version dependencies`, and a lockfile licence check
   of the result. Verify: every licence is MIT, Apache-2.0, BSD, ISC or BlueOak; record the exact version in the PR.
2. Write the migration and both schemas. Verify: the migration replays up, down, up on a throwaway local Postgres.
3. Write the key builders, the engine interface, the fake engine and the staff settings reader. Verify: `cd worker && npm run typecheck`.
4. Write the encrypted auth-state store with write-through to PostgreSQL and a cache in Redis. Verify: tests that restart the
   store with Redis emptied and still restore the session, and that no key has a TTL.
5. Update the lint rule and the lint ceiling if it drops. Verify: `npm run lint` at or below the ceiling; a test file that imports
   Baileys outside the engine fails lint.

PR 2 (controlled sending) 6. Write the per-number lock, burst window, daily cap with warm-up, quiet hours and breaker. Verify: tests on a real Redis for
two workers contending, the 15-send cool-down, the cap, the breaker opening, half-opening and closing. 7. Write the `wal-send` job: the test-list check, the limit checks, a delay with a `held` reason when a check fails, the send, the
delivery result, the pause, the release of the lock. Verify: send tests with the fake engine, including a send refused outside
production and a send to an individual chat refused. 8. Hand linked sends from the dispatcher to the queue, and release held deliveries when their reason ends. Verify: dispatcher
tests; an announcement completes only when the queued sends finish.

PR 3 (the real engine and the process) 9. Write the Baileys implementation of the interface: start with QR or pairing code, state, target list with `can_post`, send with
an optional reply, event hooks. Verify: typecheck; a test that the implementation maps each library event to a `LinkedEvent`,
with the library mocked. 10. Write the process entry point: the session lease, reconnect with backoff and jitter, the logout and restore paths, the
`wal-events` worker, the activity time and the daily reminder job. Verify: lifecycle tests with the fake engine for every
state change and for held sends released after a new link. 11. Add the container, limits and env to `deploy/`, the local guide, and the PRD and CLAUDE.md text. Verify: `docker compose -f
    deploy/docker-compose.cloud.yml config`; the guide followed from a clean checkout on a spare number, with the result recorded.

PR 4 (operator screens) 12. Write the repository, service and routes, with the role matrix test. Verify: each route called as each role; a connection in
another organisation answers 404; no secret in any answer. 13. Write the web screens in the product's design: method choice, risk notice, QR or code, target picker, status card with "Link
again". Verify: component tests, then the golden path in a browser in light mode with a fake engine, and a check of the
adjacent Integrations pages.

PR 5 (staff screens) 14. Write the staff routes and the admin pages: settings, per-organisation overrides with a reason, proxy, pause, unlink, the list
of linked numbers. Verify: admin typecheck, route tests for each staff role, an audit entry for every change, and the pages
checked in a browser. 15. Run the full check of every app and record the result. Verify: typecheck, lint, format, duplicates and the full test suite for
api, worker, web and admin; gitleaks.

### Pull requests

- PR 1 carries the docs of this unit (intent, spec, plan, ADR) and steps 1 to 5. Gate: the owner approves the plan first.
- PR 2 carries steps 6 to 8, PR 3 steps 9 to 11, PR 4 steps 12 and 13, PR 5 steps 14 and 15. Each branches from the latest
  `main` after the one before it merges, is reviewed with `/code-review`, and is merged by the owner's rule (ADR 0023).
- The ADR flips to Accepted when the plan is approved and is added to the index in that commit.
- A release tag needs the owner's explicit yes. The deploy needs the process container, so api, worker, web and admin are released
  together and the migration runs in the playbook's migrate step.

### Risks and mitigations

- WhatsApp bans a customer's number, or acts against ChannelOps -> the method is off by default and enabled per organisation;
  a plain risk notice with recorded acceptance; staff limits and a switch. The owner accepted this and legal advice is still
  open; no customer is switched on before the owner says so.
- The library breaks after a WhatsApp change -> one interface, a pinned version, the staff switch, and a plain state in the UI.
- Two workers open the same session -> a Redis lease, tested with two contenders.
- Redis is lost -> PostgreSQL holds the encrypted session and the process restores it, tested.
- A session secret leaks -> encryption, no logging of session or proxy values, and a test that scans responses and logs for them.
- A limit that is wrong (too high or too low) -> staff set every value without a release; defaults start low.
- Memory per session is higher than expected -> the plan measures it in PR 3 and sets the container limit from the result.
- A held send never releases -> a maximum hold of 7 days after which it fails with a plain reason, tested.
- DEV-189 and this unit both add a migration -> the number is chosen on the day; the later PR renumbers.
- Lint warnings rise -> extract helpers in the same change; the ceiling is never raised.

### Proof

- Tests: the spec's requirements map to the worker tests (1, 5 to 16, 18, 22, 24), the api tests (2 to 4, 20, 21, 22 and the
  role matrix), the web tests (2, 3, 14, 21), the admin checks (20) and the local guide (26).
- Manual: link a spare number by QR and by code in a development copy; send to a test group on the allowed list; unlink the device
  from the phone and see "Logged out" and held sends; link again and see them sent; switch the method off in the admin app and see
  the sends stop; confirm the browser pages in light mode.

## Deviations log

- PR 1 did not add the Baileys dependency (it moves wholly to PR 3, with the real engine), so the `@whiskeysockets/baileys`
  lint rule was proven with a probe file instead.
- PR 2 added `showTyping` to the engine interface (the optional typing presence needs it), a `time_zone` staff setting
  (organisations have no time zone column, so quiet hours read `wal_time_zone` or `wal_org_<id>_time_zone`, default UTC), and
  `lib/whatsapp-linked/handoff.ts` and `job.ts` so the dispatcher can queue a send without importing the processor.
  `completeIfDone` is exported from `channel-dispatch.ts` for the `wal-send` processor. The `wal-send` worker itself is wired
  into the `whatsapp-linked` process in PR 3.
- PR 3 installed `@whiskeysockets/baileys` 7.4.0 (exact, MIT; every new package in the lockfile is MIT, BSD, ISC, Apache-2.0 or
  BlueOak). The engine lists groups and community announcement groups only: WhatsApp channels cannot be listed reliably, so a
  channel is not offered as a target yet (the send job still accepts a channel id). The staff proxy is accepted as an optional
  `agentFor` hook but no proxy library is installed, so the proxy setting takes effect in PR 5 once a proxy library is chosen
  and its licence checked. The engine emits `qr`, `pairing_code` and `closed` events, and the screen asks for a link through a
  `link-request` Redis key. Step 11's spare-number check and the memory per linked phone could not be run without a live
  phone; the process alone measures about 55 MB after loading the library.
- PR 4 put the linked-phone option on the Integrations page as its own card ("WhatsApp groups from a linked phone") beside the
  official WhatsApp card, so the method choice is the two cards; the card shows only when staff have switched the method on. The
  list of groups is asked for through Redis: the screen sets `targets-request`, the process answers into `targets` (kept ten
  minutes), and adding a group is refused with a 409 once that list has expired. The supervisor now also stops a session whose
  row is no longer `active` or `linking` (an unlinked number). A number's status read is open to every member; the role matrix
  covers only the Org Owner/Org Admin routes.
- PR 5 put the staff routes in `api/src/routes/admin-whatsapp-linked.ts` under `/admin/whatsapp-linked` and the pages in
  `admin/src/app/whatsapp-link/` (linked phones) and `admin/src/app/whatsapp-link/settings/` (switches and limits). Reading is
  open to every staff role; changing a setting, a switch, a proxy or unlinking needs a super admin, as the email limits do,
  except pause and resume, which support staff may also use because pausing is the quick, reversible way to stop a number.
  Each unlink writes its audit entry before the unlink starts (the unlink waits up to 20 seconds for the process to let go of
  the number, too long to hold a transaction), so it can never happen unrecorded; an unlink that then fails leaves an entry
  saying it was requested. The proxy takes http and https addresses only,
  through `https-proxy-agent` 7 (MIT, a new direct dependency of the worker); SOCKS is not supported. A proxy is read when the
  number connects, so a change applies after a pause and resume. The worker refuses to connect a number whose stored proxy it
  cannot read, so it never falls back to a direct connection. The proxy address is encrypted, is never returned and is never
  written to the audit log (it records "set", "replaced" or "none"). The numbers list shows each number's sends today and
  breaker state from Redis, and shows them as unknown when Redis cannot be reached.
- After PR 6, channels are listed (#922, #923): the engine asks WhatsApp for the channels the number owns or administers
  (`newsletterAdminCapabilities`) and reads each name, so the PR 3 note above that channels cannot be listed no longer holds.
  When that lookup fails the list carries `channelsUnavailable` and the picker says so (#924). The risk notice now says
  "groups and channels" and its version is `2027-01-02`, so everyone who accepted the earlier text accepts again before
  linking another phone.
- Socket health (#926): the engine reads the current WhatsApp Web version when it opens a socket (kept for an hour, with the
  library's built-in version as the fallback and a log line), puts a 60 second limit on a send (a send that is never answered
  ends the socket and fails as unconfirmed, with a note to check the group, because it may still have gone out), and probes a socket that has been silent for 15 minutes with a small query once in each idle period,
  ending the socket when the probe is not answered in 20 seconds so the supervisor reopens it. These values are
  constants in the engine, not staff settings.
