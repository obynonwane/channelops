---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-24
---

# Spec: A Slack workspace admin can finish the install, and the owner can send the request without emailing

The owner gets a "Copy link and message" option on the Slack card. It makes a link that lasts 7 days and works once, and a workspace admin with no
ChannelOps login can open it, approve in Slack, and the workspace connects to the owner's organisation. The email option uses the same link, and the
card now reports honestly when an email could not be sent. The owner sees waiting links and can cancel them. This carries out what PRD section 7
already promises ("admin does not need a ChannelOps account"); it needs one new decision, ADR 0031.

## Requirements
1. An Org Owner or Org Admin can create a Slack install link. It lasts 7 days, can be used once, and may name the Space the owner is in.
2. The Slack card offers "Copy link and message" without asking for an email address. It shows a message with a `[workspace name]` placeholder, the
   link, and a line saying the link works for 7 days and once, with a Copy message button. Email stays as a second option.
3. Opening a live link in any browser, signed in or not, sends the person to Slack's approval page. A link that is used, cancelled or expired shows
   a plain page that says so and tells them to ask the sender for a new one.
4. When Slack sends the admin back with a link, the api claims the link once, connects the workspace to the link's organisation and Space (reusing an
   existing connection for the same Slack team, as today), records it in the activity log, and shows the admin a plain "done" page with the workspace
   name and no ChannelOps sign-in. If Slack refuses the code, the link is released so the admin can try again until it expires.
5. The signed-in Connect flow is unchanged.
6. The email option sends a link of the same kind, so it works for the admin and lasts 7 days. When email is not set up or the send fails, the api
   answers an error and the card shows it. It never shows "Request sent" unless the email was handed to the mail service.
7. The owner sees waiting links under the Slack card (date made, expires on, Cancel). A cancelled link stops working at once. A workspace that
   connected through a link says so in the connection list ("Connected through a link you sent").
8. At most 5 links wait per organisation; asking for a sixth says to cancel one. Creating a link is rate limited like other connector writes.
9. The secret exists only inside the link. It is stored as a hash, never logged and never returned by a list.
10. Every link read and write is scoped by `orgId`; one organisation cannot list, cancel or use another's link through the api.
11. The page wording is plain: no "OAuth", "token" or "state".

## Design
Flow:
1. Owner clicks Copy link and message. `POST /api/connectors/slack/install-links` creates a row and returns the link
   `<web address>/slack-install#<secret>`. The secret is after the `#`, which a browser never sends, so the first request does not log it. Slack's return step carries it in `state`, so the api's access log sees it on that step.
2. The admin opens it. The public web page `/slack-install` reads the secret from the address and posts it to
   `POST /api/connectors/slack/install-link/open`. The api looks up the hash. If live, it answers Slack's authorize URL with
   `state = "link." + secret` and the page goes there. If not (404), the page says the link expired.
3. Slack redirects to the existing `GET /api/connectors/slack/callback`. A `state` that starts with `link.` takes the link path (no session);
   any other state takes today's session path.
4. The link path claims the row (`UPDATE ... SET used_at = now() WHERE hash = $1 AND used_at IS NULL AND cancelled_at IS NULL AND expires_at > now()
   RETURNING`), calls `exchangeSlackCode(db, code, link.orgId)`, saves the home Space from the link, stores `connectionId` on the link and
   `connectedVia` on the connection, writes the activity entry, and redirects to the web "done" page. On an exchange error it clears `used_at`.
5. The Slack app's redirect URL does not change.

Layering (ADR 0017): routes validate and answer; a service `slack-install-links.ts` holds create, claim, release and cancel; a repository
`repositories/slack-install-links.ts` holds queries with `orgId` on every tenant read and write. The claim by hash is the one lookup without an
`orgId` (the link itself identifies the organisation) and is named and allow-listed with that reason in the org-scope test.

### Data
Migration `0114_slack_install_links` (UP and DOWN; replays on an empty database):

+---------------+------------------------------------+---------------------------------+
| Column        | Type                               | Note                            |
+===============+====================================+=================================+
| id            | uuid pk                            |                                 |
+---------------+------------------------------------+---------------------------------+
| org_id        | uuid not null                      | references orgs                 |
+---------------+------------------------------------+---------------------------------+
| space_id      | uuid null                          | references spaces               |
+---------------+------------------------------------+---------------------------------+
| created_by    | uuid not null                      | references users                |
+---------------+------------------------------------+---------------------------------+
| token_hash    | text not null unique               | SHA-256 hex of the secret       |
+---------------+------------------------------------+---------------------------------+
| expires_at    | timestamptz not null               | now + 7 days at creation, UTC   |
+---------------+------------------------------------+---------------------------------+
| used_at       | timestamptz null                   |                                 |
+---------------+------------------------------------+---------------------------------+
| cancelled_at  | timestamptz null                   |                                 |
+---------------+------------------------------------+---------------------------------+
| connection_id | uuid null                          | references platform_connections |
+---------------+------------------------------------+---------------------------------+
| created_at    | timestamptz not null default now() |                                 |
+---------------+------------------------------------+---------------------------------+

An index on `(org_id, created_at desc)`. `connectedVia` is a key in the existing connection `meta` json, not a column.

### Interfaces
- `POST /api/connectors/slack/install-links` (org admin) body `{ spaceId?: uuid }` answers `{ id, url, expiresAt }`; 409 with a plain message at 5 waiting.
- `GET /api/connectors/slack/install-links` (org admin) answers `{ links, nextCursor }` for waiting links, paged per ADR 0030.
- `DELETE /api/connectors/slack/install-links/:id` (org admin) cancels a waiting link; 404 if not this organisation's.
- `POST /api/connectors/slack/install-link/open` (public, rate limited) body `{ secret }` (base64url, 20 to 64 characters) answers `{ url }`, or 404 when the
  link is used, cancelled, expired or unknown, or 503 when Slack is not set up on the server.
- `POST /api/connectors/slack/install-request` now creates a link and emails it; answers 503 `We could not send the email because email is not set up.` or
  502 `We could not send the email. Please copy the link and send it yourself.` on failure.
- Web: a new component beside the Slack card (like `telegram-waiting-steps.tsx`); two public pages, `web/src/app/slack-install/page.tsx` (opens the
  link) and `web/src/app/slack-install-done/page.tsx` (`?status=done|expired|failed&workspace=`), light theme, CSS variables.
- No new environment variable. Slack app settings are unchanged.

## Policy check
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Policy                      | Result | Note                                                                          |
+=============================+========+===============================================================================+
| Consistent with SAAS_PRD.md | pass   | PRD section 7 already promises an admin without a ChannelOps account; this    |
| (or the departure is        |        | delivers it. The PRD gets the copy-link option and the 7 days.                |
| stated)                     |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Locked stack and accepted   | pass   | New ADR 0031 for the link as proof. No stack change.                          |
| ADRs not contradicted, or a |        |                                                                               |
| new ADR                     |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| CLAUDE.md product rules     | pass   | Plain wording; `expires_at` is UTC; no send or env logic touched.             |
| hold (plain language, env   |        |                                                                               |
| gate, UTC, one variant per  |        |                                                                               |
| platform)                   |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Layering: routes HTTP only, | pass   | As in Design.                                                                 |
| services logic,             |        |                                                                               |
| repositories queries        |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Migrations have a working   | pass   | 0114; checked in the plan.                                                    |
| DOWN and replay on an empty |        |                                                                               |
| database                    |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Tenant isolation: no query  | pass   | Every read and write takes `orgId`; the claim by hash is the single named     |
| can return another org's    |        | exception.                                                                    |
| rows                        |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Secrets stay out of code,   | pass   | Hash only at rest; secret never logged; no new variable.                      |
| logs, images, telemetry;    |        |                                                                               |
| new env vars in             |        |                                                                               |
| .env.example                |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| API contract change: api    | pass   | New routes and a changed `install-request` answer: api, web and migration     |
| and web released together   |        | 0114 together.                                                                |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| CLAUDE.md, deploy docs and  | pass   | PRD section 7 and the work-folder notes; RUNBOOK mentions the Slack steps     |
| the PRD updated in this     |        | only if the redirect changes, which it does not.                              |
| unit                        |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+
| Decision made or changed    | yes    | ADR 0031, status Proposed.                                                    |
| (write the ADR now)         |        |                                                                               |
+-----------------------------+--------+-------------------------------------------------------------------------------+

## Changes after review of PR 1
Found by `/code-review` on PR 1 and recorded here and in the plan's Deviations log; none changes a requirement, and each serves one.
- The link secret moved from the address path to the part after `#` (requirement 9: never logged; the api logger and the web server log request paths).
- A link also stops working when its maker is no longer an Org Owner or Org Admin, and refuses to make or open a link when Slack is not set up.
- A link installing a workspace that is already connected does not change that connection's Space or origin.
- A link can be cancelled while an admin is using it, and then stays cancelled.
- Accepted: the cap of 5 waiting links is a courtesy limit checked before insert, so two requests at the same instant can leave 6.

## Flagged concerns
- **A live link is a bearer secret.** Anyone holding it can connect a Slack workspace of their choosing to the organisation until it is used,
  cancelled or expires. The harm is bounded (no channel is imported by connecting, nothing is sent unless the owner sends there, the owner sees it
  and can disconnect) and ADR 0031 records it. The intent already chose this (open questions 2 and 3); I list it so the spec gate is a deliberate yes.
- **I cannot test a real Slack install here.** Tests will fake Slack's code exchange. The end-to-end proof needs the owner or a Slack test workspace
  after release; the plan will say so under "Not verified".

## Open questions resolved
1. Which options for a non-admin -> both, copy first, email second (requirements 2 and 6).
2. How long and how many uses -> 7 days, once, owner can cancel (requirements 1 and 7).
3. Connect straight away or wait for confirmation -> straight away, visible, can disconnect (requirements 4 and 7).
4. Carry the Space -> yes (requirement 1).
5. Scope -> Slack only; Discord and the others become backlog issues.
6. Fix the false "Request sent!" and ignored email failure here -> yes (requirement 6).

## Out of scope
- Other connectors that need an admin (Discord, Teams, Google Chat); to be filed as backlog issues.
- Slack re-authorisation for more scopes (separate in-app flow, unchanged).
- A "wait for owner to confirm" step.
- Changing the scopes Slack asks for.
