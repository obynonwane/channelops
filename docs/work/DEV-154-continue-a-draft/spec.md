---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-22
---

# Spec: Continue a draft announcement to send

A draft's page gets a "Continue" button. It reopens the compose page with the draft's title, message, Space, email details,
attachments and recipients filled in, and the person goes on through Format, Review and Send exactly as for a new announcement. The
compose page updates that same draft instead of creating a new one, so no copy is left behind. This also stops a second draft being
created when someone goes back from Preview and formats again.

## Requirements
1. **Continue on the draft page.** A draft's page shows a "Continue" button beside "Edit draft" and "Delete draft", to the people who
   may edit that draft (those for whom `canDraft` is true). Other people and non-draft announcements do not see it.
2. **Opening the draft in compose.** "Continue" goes to `/announcements/new?draftId=<id>`. The compose page loads the draft and fills in
   title, message, Space, email subject, email sender domain, attachments and "Send to" (mode, audiences or channels, with channel names
   shown in the picked row). The person lands on the Compose step.
3. **Not available.** If the draft is not found, is not in draft status any more, or the person may not edit it, the compose page shows
   "That draft is no longer available." with a link back to Announcements, and nothing else is filled in. A draft of another Space or
   organisation answers "not found", never "forbidden" (ADR 0028).
4. **Same Space.** While continuing a draft the Space cannot be changed: its recipients belong to that Space.
5. **One draft, not two.** Clicking "Format for all channels" for a draft that already exists (a continued one, or one made earlier in
   the same visit and returned to with "Back") updates that draft's title, message, email details, attachments and recipients, and
   formats it again. It does not create another announcement. A new announcement still creates its draft the first time.
6. **Updating keeps its safeguards.** Updating through compose records a message version when the message changed, as an edit on the
   draft page does today, and is refused for a person who may not draft in that Space.
7. **Same checks at send.** Sending, scheduling or submitting for approval from a continued draft runs the same checks as a new
   announcement (duplicate and volume confirmations, who may send, approval rules). A Space Drafter ends at "Submit for approval",
   never at a send they may not do.
8. **Sent once.** After "Send now" the announcement that was continued is the one sent, and no second announcement is created.
9. **Plain wording.** "Continue", "That draft is no longer available.", "Back to announcements". No technical words.
10. **Nothing else changes.** The announcements list, drafts with no formatting yet, scheduling, confirmation tracking and
    link tracking behave as before; they are chosen on the last step as today.

## Design
Web: `DraftControls` gains the Continue button (a link). The compose page reads `draftId` from the query, loads the draft with
`announcements.get` and `announcements.recipients`, sets its fields, and keeps `announcementId` so that `handleFormat` updates instead
of creating when an id exists. The Space picker is disabled when a draft id is present.

Api: `PATCH /api/announcements/:id` already accepts title, message, email subject and recipients. It gains `emailDomainId` and
`attachmentUrls` (both already columns on `announcements`), so compose can save everything it holds. The `GET /api/announcements/:id`
response already carries these columns; the web type is widened to read them.

### Data
No table, column or migration change. `announcements.email_domain_id` and `attachment_urls` exist.

### Interfaces
- `PATCH /api/announcements/:id` body adds `emailDomainId: uuid | null` and `attachmentUrls: string[]` (max 5, as on create). Same
  draft-only and `canDraftInSpace` checks as today.
- `GET /api/announcements/:id`: unchanged.
- Web: `/announcements/new?draftId=<id>`; button "Continue" on `announcements/[id]`.
- Wording: "Continue", "That draft is no longer available.", "Back to announcements".

## Policy check
+---------------------------------------+--------+---------------------------------------------------------------------+
| Policy                                | Result | Note                                                                |
+=======================================+========+=====================================================================+
| Consistent with SAAS_PRD.md (or the   | pass   | Adds a short note to the announcements section on continuing a      |
| departure is stated)                  |        | draft                                                               |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Locked stack and accepted ADRs not    | pass   | ADR 0027 holds: recipients stay changeable until approval; a draft  |
| contradicted, or a new ADR            |        | is not yet approved                                                 |
+---------------------------------------+--------+---------------------------------------------------------------------+
| CLAUDE.md product rules hold (plain   | pass   | No send path changes; the env gate is applied at send as before     |
| language, env gate, UTC, one variant  |        |                                                                     |
| per platform)                         |        |                                                                     |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Layering: routes HTTP only, services  | pass   | Two optional fields added through the existing route, service and   |
| logic, repositories queries           |        | repository                                                          |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Migrations have a working DOWN and    | n/a    | No migration                                                        |
| replay on an empty database           |        |                                                                     |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Tenant isolation: no query can return | pass   | The existing org-scoped `getAnnouncement` and `canDraftInSpace`     |
| another org's rows                    |        | checks are reused; a test covers another organisation               |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Secrets stay out of code, logs,       | pass   | None                                                                |
| images, telemetry; new env vars in    |        |                                                                     |
| .env.example                          |        |                                                                     |
+---------------------------------------+--------+---------------------------------------------------------------------+
| API contract change: api and web      | pass   | The PATCH gains two optional fields; release api and web in one tag |
| released together                     |        |                                                                     |
+---------------------------------------+--------+---------------------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD    | pass   | PRD note; no CLAUDE.md or deploy change                             |
| updated in this unit                  |        |                                                                     |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Decision made or changed (write the   | no     |                                                                     |
| ADR now)                              |        |                                                                     |
+---------------------------------------+--------+---------------------------------------------------------------------+

## Flagged concerns
None. One thing to know: drafts already left behind by earlier format attempts stay as they are; "Continue" lets the owner finish or
delete them (requirement 5 stops new ones from being made).

## Open questions resolved
- Continue reopens compose or the draft page gains its own send steps? -> Compose (one way to send).
- "Continue" on the announcements list? -> Not in this unit.
- What does a Drafter see? -> "Continue" ends at "Submit for approval" (requirement 7).
- Clean up old drafts? -> No.

## Out of scope
- A "Continue" action on the announcements list.
- Cleaning up or flagging old drafts.
- Saving schedule, confirmation tracking or link tracking on the draft before the last step.
- Changing the Space of a draft.
