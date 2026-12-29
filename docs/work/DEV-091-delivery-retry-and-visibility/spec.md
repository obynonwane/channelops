---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for Obinna Johnson)
created: 2026-12-08
---

# Spec: Retry failed deliveries, Slack channel health, readable announcement text

An operator can retry one failed delivery from the announcement page, and it re-sends to that channel only. The Slack card on the integrations page shows the health of each Slack channel, as Telegram does. The announcement detail page shows the message with its formatting.

## Requirements
1. `POST /api/announcements/:id/deliveries/:channelId/retry` re-sends a failed delivery to that one channel. It returns 202 with `{ retried: true }`.
2. The route refuses with plain-English errors: 404 if the announcement or the delivery is not in the caller's org; 409 if the delivery is not `failed`; 403 if the caller is below Space Operator in the announcement's Space (Org Owner and Org Admin always pass; Space Admin and Space Operator pass; Drafter and Viewer do not).
3. A retry resets the delivery to `pending`, clears its error, sets `attempt_count` to 0 (SAAS_PRD.md section 10.6: a manual retry resets the counter) and queues one `channel-dispatch` job for that channel, with the announcement's `env`.
4. Two quick clicks queue one job: the second request finds the delivery no longer `failed` and gets 409.
5. A retry never sends a test target to production or the reverse: the job carries the channel's own `env`, and the worker already refuses a mismatch.
6. A retry does not change the org's plan send count. Slack and Telegram cost no credits. SMS deliveries are not retried by this route (it answers 409 "Use Retry on the SMS banner"), because they have their own credit check in `retry-sms-failed`. Other channels use the normal dispatch, which charges credits as a first send does.
7. On the announcement page, each failed delivery row shows a Retry button for members who may retry. While the request runs the button reads "Retrying…" and is disabled. When it finishes, the delivery list refreshes and shows the new status and note. A failure shows the API's plain message under the row. Members who cannot retry see no button.
8. The delivery list endpoint returns what the page needs to decide: each delivery row's `canRetry` is true only when its status is `failed` and the caller may retry (so the page does not re-implement role rules).
9. The Slack card on the integrations page lists each Slack channel of each connection with the same `ChannelStatus` as Telegram (Connected, Disconnected with the time, Reconnect link). A connection with no channels yet says "No channels yet. Use Sync channels."
10. The announcement detail page renders the message as formatted text: bold, italic, lists, links and line breaks. Links open in a new tab with `rel="noopener noreferrer"`. Raw HTML in the message is shown as text, never run.
11. Each new behaviour has tests: the route (happy path, 404, 409, 403 per role, double click), the repository, the web components, and the markdown rendering (including an HTML injection case).

## Design
Retry reuses the pipeline that already sends one channel: the `channel-dispatch` worker processes one channel (Slack and Telegram included), and `sentUpdate` clears an old failure message when a retry succeeds. So the new api code only checks, resets and queues; the worker is unchanged.

The role check is new. Today the send and correction routes check only that the caller belongs to the org. This route resolves the caller's Space role from `space_members` (Space of the announcement) and applies the SAAS_PRD.md section 16.3 matrix ("Send"). A shared helper `canOperateSpace(db, userId, orgRole, spaceId)` sits next to `canManageSpace` in `api/src/lib/space-access.ts`, and the delivery list uses the same helper to compute `canRetry`.

Layers: route (HTTP, Zod params) -> service `retryDelivery` (checks, reset, queue) -> repositories (`delivery.ts` for the reset and the status read; `spaces.ts` for the member).

Markdown: a small renderer in `web` that turns the message into safe elements. The decision is to write it without a new dependency only if it stays under about 80 lines and handles the cases above; otherwise add `react-markdown` (MIT) with raw HTML left off. The plan decides after a short trial, and a new dependency is recorded in the PR.

### Data
No migration. Uses `delivery_log.status`, `error`, `attempt_count`. Time fields are unchanged (UTC).

### Interfaces
- `POST /api/announcements/:id/deliveries/:channelId/retry`, params validated with Zod (`uuid`). Responses: 202 `{ retried: true }`; 403 `{ error: "You need to be an operator in this space to retry a send." }`; 404 `{ error: "Not found" }`; 409 `{ error: "Only a failed send can be retried." }`.
- `GET /api/announcements/:id/delivery`: each row gains `canRetry: boolean`.
- `web/src/lib/api.ts`: `announcements.retryDelivery(id, channelId)`; `canRetry` on the delivery type.
- Wording: button "Retry"; running "Retrying…"; note under the list "A retry sends to this channel only."
- Integrations page: Slack channel rows use `ChannelStatus` and the existing `getChannelsByConnection` health fields.

## Policy check
+----------------+--------+--------------------------------------------------------------------------------------------+
| Policy         | Result | Note                                                                                       |
+================+========+============================================================================================+
| Consistent     | pass   | Section 10.6 manual retry resets the counter; section 16.3 send permission. PRD says the   |
| with           |        | operator is also given a retry option in the failure notice: out of scope here.            |
| SAAS_PRD.md    |        |                                                                                            |
| (or the        |        |                                                                                            |
| departure is   |        |                                                                                            |
| stated)        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Locked stack   | pass   | ADR 0017 followed. A markdown dependency, if added, is not a stack change.                 |
| and accepted   |        |                                                                                            |
| ADRs not       |        |                                                                                            |
| contradicted,  |        |                                                                                            |
| or a new ADR   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md      | pass   | env carried to the job; worker gate stays.                                                 |
| product rules  |        |                                                                                            |
| hold (plain    |        |                                                                                            |
| language, env  |        |                                                                                            |
| gate, UTC, one |        |                                                                                            |
| variant per    |        |                                                                                            |
| platform)      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Layering:      | pass   | New service and repository function.                                                       |
| routes HTTP    |        |                                                                                            |
| only, services |        |                                                                                            |
| logic,         |        |                                                                                            |
| repositories   |        |                                                                                            |
| queries        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Migrations     | n/a    | No migration.                                                                              |
| have a working |        |                                                                                            |
| DOWN and       |        |                                                                                            |
| replay on an   |        |                                                                                            |
| empty database |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Tenant         | pass   | Every query takes `orgId`; tested with another org's id.                                   |
| isolation: no  |        |                                                                                            |
| query can      |        |                                                                                            |
| return another |        |                                                                                            |
| org's rows     |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Secrets stay   | pass   | None added.                                                                                |
| out of code,   |        |                                                                                            |
| logs, images,  |        |                                                                                            |
| telemetry; new |        |                                                                                            |
| env vars in    |        |                                                                                            |
| .env.example   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| API contract   | pass   | New route and a new `canRetry` field; the web ignores a missing field safely (no button),  |
| change: api    |        | so an old api is harmless.                                                                 |
| and web        |        |                                                                                            |
| released       |        |                                                                                            |
| together       |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md,     | pass   | RUNBOOK gets one line on retry; no PRD change.                                             |
| deploy docs    |        |                                                                                            |
| and the PRD    |        |                                                                                            |
| updated in     |        |                                                                                            |
| this unit      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Decision made  | no     |                                                                                            |
| or changed     |        |                                                                                            |
| (write the ADR |        |                                                                                            |
| now)           |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+

## Flagged concerns
- The existing send, correction and SMS-retry routes do not check the Space role either. This unit adds the check only to the new route. Fixing the others is a separate issue (to be opened).
- `retry-sms-failed` stays as is; the new route does not replace it.

## Open questions resolved
- Which roles may retry -> Space Operator and above, as send.
- Does a retry count against plan limits -> no.
- One channel or all failed -> one channel.
- Markdown where -> the announcement detail page only.

## Out of scope
- "Retry all failed", and automatic retry changes.
- Role checks on routes other than the new one.
- Markdown on the announcements list, the composer preview or partner-facing pages.
- Emailing the operator a retry link.
