---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-29
---

# Spec: Protect email deliverability

Mail we send must stop going to addresses that bounced, complained or unsubscribed. A new sending domain ramps up its daily volume
instead of sending a whole list on day one, and staff see bounce and complaint rates, get warned, and can pause an organisation.
Customers are guided to a trustworthy domain (including a DMARC record), and every limit and threshold is a staff setting in the
admin app. Provider-specific parts stay in the adapters.

## What reading the code found (changes the intent's picture)
- **An announcement email is sent to an address that bounced, complained or unsubscribed.** The worker checks the block list only on
  the SMS path (`channel-dispatch.ts`); the email path has no check. `isEmailBlocked` is used only for conversation replies. This is the
  first thing to fix.
- **The one-click unsubscribe header points at a web page, not at an endpoint that accepts the mail client's POST**, and its token is the
  unsigned `base64url(email:orgId)`, so anyone who knows an address and an organisation id can unsubscribe the address.
- Events are not de-duplicated (`applyEmailEvent` ignores `eventId`); soft bounces are recorded and never counted; complaints are stored
  only as a block-list row; there is no per-recipient send log, so no rate can be computed today.
- The Resend adapter already looks up SPF, DKIM, DMARC and MX in DNS; the SES adapter does not look up anything.

## Requirements
Suppression and events:
1. The worker's email path skips an address that is on the organisation's block list (platform `email` or null, compared lower-case):
   the delivery is `skipped` with the same "Suppressed: <reason>" wording the SMS path uses. Addresses are stored lower-case.
2. A bounce or complaint event is applied once: a second delivery of the same event id changes nothing (#764). Complaints are recorded
   with a time, like bounces.
3. An address with N soft bounces in D days (staff settings; defaults 3 and 7) is added to the block list with reason `bounce`.
4. Every email we send for an organisation, including an answer to a conversation, goes through the provider that holds the sending
   domain and names the organisation's tenant (#765). Platform mail uses a platform configuration set, so its bounces show in SES's own
   account figures; it is not attributed to an organisation.
5. A received reply that fails DMARC is rejected as spam only when the sender's policy is quarantine or reject; under `p=none` it is
   kept and shown with a note that the sender could not be verified (#767). Where the provider gives no policy (Resend) the existing rule stands.

Unsubscribe and consent:
6. Each email carries a signed unsubscribe link; `List-Unsubscribe` points at an api endpoint that accepts the mail client's one-click
   POST (`List-Unsubscribe=One-Click`) and blocks the address at once. The visible link opens a page that does the same after a
   click. Tokens issued before this change keep working for 90 days.
7. Adding an email contact requires the person adding it to confirm that the people expect to hear from the organisation; who and when
   is stored with the channel. An API client must send the confirmation too.

Domains:
8. A sending domain's status shows plain-language checks: signing (DKIM) ready, return address ready, SPF present, and DMARC present and
   its policy. A missing DMARC record is a warning with the record to add; it does not stop sending. Checks use DNS lookups, for every provider.

Volume:
9. Each sending domain has a daily limit that starts at a staff-set number and grows by a staff-set factor each day the domain sends,
   up to a staff-set maximum. Staff can set a different limit for one organisation.
10. A send that would pass the limit is not sent: its delivery is `held` with a plain note, and it is sent automatically the next day
    (UTC) with no action by the operator. Sends below the limit are not delayed.

Monitoring and pausing:
11. Daily send counts per organisation and domain, and bounce and complaint counts, give a rate over the last 7 days. A rate is judged
    only with at least 100 sends in that window.
12. At the warn thresholds an alert is raised (admin banner, an open alert on the organisation's staff page, and an email to the staff
    addresses in the settings). At the pause thresholds the organisation's email sending is paused automatically (a staff setting turns
    auto-pause off), its sends are `held` with a plain note, and staff are alerted. Staff can pause and resume an organisation by hand.
13. All thresholds, limits, recipients and the auto-pause switch are edited on one admin page, are audited, and are seeded by migration.
    Only a super admin changes them; any staff member reads them.

Setup and safety:
14. The deploy guide (`deploy/ses/`) lists what stays for the owner: production access, DNS records for the platform's own sending
    domain (SPF, DKIM, DMARC), Google Postmaster Tools, and what to expect while a domain warms up.
15. No code outside the adapter folders names a provider. Every new variable is in each app's `.env.example`. Tenant isolation holds:
    one organisation's counts, limits, alerts and pause never reach another's.

## Design
```
send:    worker email path -> block list? -> org paused? -> daily limit (atomic count) -> provider send (tenant = org)
events:  webhook -> applyEmailEvent (once per event id) -> bounce/complaint rows (+ from domain) -> soft-bounce rule -> block list
monitor: worker job every hour -> rates per org (7 days) -> alert and/or auto-pause -> staff email
domain:  GET dns -> provider records + DNS lookups (SPF, DMARC) -> checks[] shown in Settings, Email domains
```
The daily limit is claimed with one atomic update (`UPDATE ... SET sent = sent + 1 WHERE sent < limit RETURNING`), so concurrent
workers cannot pass it. A held delivery is retried by a delayed job at 00:05 UTC the next day.

### Data (migration numbers are in the plan; each has a working DOWN)
- `email_bounces`: add `event_id` (unique with `org_id` where not null), `from_domain`, and allow bounce type `complaint`.
- `email_daily_sends(org_id, domain, day, sent)`, primary key (org_id, domain, day), tenant-isolated like other org tables.
- `email_deliverability_alerts(id, org_id, level warn|pause, kind bounce|complaint, rate, window_start, created_at, resolved_at)`.
- `orgs`: `email_paused_at`, `email_paused_reason` (null when sending). Set by auto-pause or staff.
- `channels`: `consent_confirmed_by`, `consent_confirmed_at` for email contacts.
- `inbound_emails`: `sender_unverified boolean default false`.
- `system_settings` keys (seeded; existing table): `email_limits.start_per_day` 200, `email_limits.growth_factor` 2, `email_limits.max_per_day`
  (the SES account limit, set by staff), `email_suppression.soft_bounce_count` 3, `.soft_bounce_days` 7, `email_alerts.warn_bounce_rate` 2%,
  `.warn_complaint_rate` 0.1%, `.pause_bounce_rate` 5%, `.pause_complaint_rate` 0.3%, `.min_sends` 100, `.auto_pause` on, `.recipients`.
- Org-specific limit: a row in `system_settings` under `email_limits.org.<org id>` (audited like the credit overrides).

### Interfaces
- `GET /api/email-domains/:id/dns` gains `checks: { id, label, state ok|warn|fail, help }[]` (plain words).
- `POST /api/unsubscribe/one-click/:token` (public, signed token, form body `List-Unsubscribe=One-Click`); `POST /api/unsubscribe` keeps
  legacy tokens for 90 days. The token is an HMAC of address and organisation with `BETTER_AUTH_SECRET`; no new secret.
- Email channel creation and import take `consentConfirmed: true` (required for platform `email`).
- Admin routes (superadmin writes): `GET|PUT /admin/deliverability-settings`, `PUT|DELETE /admin/deliverability-settings/orgs/:orgId`,
  `GET /admin/deliverability` (rates, open alerts), `POST /admin/orgs/:orgId/email-pause` and `.../email-resume`.
- Admin pages: `deliverability` (rates, alerts, pause) and `deliverability-settings`; a banner in the layout while an alert is open.
- Web: a consent tick box where email contacts are added or imported; the DMARC and return-address checks on Email domains; a note on a
  conversation whose sender could not be verified.
- Environment: `SES_PLATFORM_CONFIGURATION_SET` (api, worker; optional).
- Queue: a repeatable `email-deliverability` job (hourly) and delayed retry jobs for held deliveries.

### Role and route matrix
+------------------------+----------------+-----------------+----------+----------+----------+-------------+-----------+
| Route                  | Needs          | No membership   | Viewer   | Drafter  | Operator | Space Admin | Org Admin |
+========================+================+=================+==========+==========+==========+=============+===========+
| `GET                   | as today       | 404             | as today | as today | as today | as today    | as today  |
| /api/email-domains/:   |                |                 |          |          |          |             |           |
| id/dns` (checks added) |                |                 |          |          |          |             |           |
+------------------------+----------------+-----------------+----------+----------+----------+-------------+-----------+
| `POST                  | valid signed   | allowed(public) | n/a      | n/a      | n/a      | n/a         | n/a       |
| /api/unsubscribe/      | token          |                 |          |          |          |             |           |
| one-click/:token`      |                |                 |          |          |          |             |           |
+------------------------+----------------+-----------------+----------+----------+----------+-------------+-----------+
| email channel create / | as today       | 404             | refused  | refused  | allowed  | allowed     | allowed   |
| import with            | (operator and  |                 |          |          |          |             |           |
| `consentConfirmed`     | up)            |                 |          |          |          |             |           |
+------------------------+----------------+-----------------+----------+----------+----------+-------------+-----------+
| `GET                   | any staff      | 401             | n/a      | n/a      | n/a      | n/a         | n/a       |
| /admin/deliverability* | login          |                 |          |          |          |             |           |
| `                      |                |                 |          |          |          |             |           |
+------------------------+----------------+-----------------+----------+----------+----------+-------------+-----------+
| `PUT                   | super admin    | 401             | n/a      | n/a      | n/a      | n/a         | n/a       |
| /admin/deliverability- |                |                 |          |          |          |             |           |
| settings*`, `POST      |                |                 |          |          |          |             |           |
| /admin/orgs/:orgId/    |                |                 |          |          |          |             |           |
| email-pause`,          |                |                 |          |          |          |             |           |
| `.../email-resume`     |                |                 |          |          |          |             |           |
+------------------------+----------------+-----------------+----------+----------+----------+-------------+-----------+

Each is proven by a test that calls it as a role below (refused) and at the needed role (succeeds).

## Policy check
+----------------------------------------------------+--------+--------------------------------------------------------+
| Policy                                             | Result | Note                                                   |
+====================================================+========+========================================================+
| Consistent with SAAS_PRD.md (or the departure is   | pass   | email sections updated in this unit                    |
| stated)                                            |        |                                                        |
+----------------------------------------------------+--------+--------------------------------------------------------+
| Locked stack and accepted ADRs not contradicted,   | pass   | carries out 0036 and 0039; ADR 0041 records limits,    |
| or a new ADR                                       |        | pause and consent                                      |
+----------------------------------------------------+--------+--------------------------------------------------------+
| CLAUDE.md product rules hold (plain language, env  | pass   | UTC days for limits; test channels are not limited     |
| gate, UTC, one variant per platform)               |        | (`env=test` sends stay immediate)                      |
+----------------------------------------------------+--------+--------------------------------------------------------+
| Layering: routes HTTP only, services logic,        | pass   |                                                        |
| repositories queries                               |        |                                                        |
+----------------------------------------------------+--------+--------------------------------------------------------+
| Migrations have a working DOWN and replay on an    | pass   | several, each with DOWN                                |
| empty database                                     |        |                                                        |
+----------------------------------------------------+--------+--------------------------------------------------------+
| Tenant isolation: no query can return another      | pass   | org-scoped repositories; tested with two organisations |
| org's rows                                         |        |                                                        |
+----------------------------------------------------+--------+--------------------------------------------------------+
| Access: a role-by-route table names the role every | pass   | table above                                            |
| changing route needs                               |        |                                                        |
+----------------------------------------------------+--------+--------------------------------------------------------+
| Secrets stay out of code, logs, images, telemetry; | pass   | one optional variable                                  |
| new env vars in .env.example                       |        |                                                        |
+----------------------------------------------------+--------+--------------------------------------------------------+
| API contract change: api and web released together | flag   | consent field and `checks` change the contract:        |
|                                                    |        | release api, worker, web and admin together            |
+----------------------------------------------------+--------+--------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this | pass   | PRD email sections, `deploy/ses/`, CLAUDE.md data      |
| unit                                               |        | model                                                  |
+----------------------------------------------------+--------+--------------------------------------------------------+
| Decision made or changed (write the ADR now)       | yes    | ADR 0041                                               |
+----------------------------------------------------+--------+--------------------------------------------------------+

## Flagged concerns
1. **Rates over 7 days, not the last 1,000 sends.** Daily counts make the 7-day window cheap and need no per-send log. Accepted intent
   said 1,000 sends; a window with at least 100 sends is the replacement. Owner to confirm.
2. **Per-domain rates are partial.** An event carries the sending domain only when the provider gives it (SES does; Resend sometimes).
   Per-organisation rates are complete. Owner to confirm per-organisation as the alerting level, per-domain shown when known.
3. **Auto-pause is on by default.** A false alarm pauses a customer's announcements until staff resume. The settings page makes this a switch.
4. **API contract:** email contacts created through the API now need `consentConfirmed: true`; existing API clients break until updated.
5. **Old unsigned unsubscribe tokens work for 90 days**, so forged unsubscribes by guess remain possible for that long.
6. **Held deliveries wait up to a day.** That is the point of the limit, and the note says so.
7. **Platform mail is not attributed to an organisation**; its bounces appear only in SES's account figures.

## Open questions resolved
- Soft bounces: 3 in 7 days -> requirement 3, staff setting.
- Start volume and growth: 200 a day, doubling -> requirement 9, staff settings.
- Thresholds: warn 2% / 0.1%, pause 5% / 0.3% -> requirement 12, staff settings (window changed, concern 1).
- Alert channel: admin banner and email to staff, no Slack -> requirement 12.
- Who overrides a limit: staff only -> requirement 9.
- Consent: tick box, stored with who and when -> requirement 7.
- One unit of about five PRs -> yes (plan).

## Out of scope
- Dedicated IPs, a Slack alert channel, spam-content scoring, list cleaning by third parties, double opt-in by email to each contact.
- Pausing an SES tenant through the AWS API (staff pause is our own flag; the AWS console pause stays as written in `deploy/ses/`).
- Production access, DNS records and Postmaster Tools themselves: the owner's steps, written up not coded.
