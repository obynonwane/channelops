---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-11-29
---

# Spec: Mobile-responsive dashboard

On a phone, an operator opens the dashboard and sees what needs them first: announcements waiting for approval and
partner questions still open. They can read an announcement's preview, approve or reject it with a short note, and send a
plain-text reply to a partner question. Everything else keeps working at desktop widths exactly as it does today. This unit
changes the web app only: the approve, reject and reply routes and the data to list pending items already exist.

## What the code already has (read 2026-11-29)

- **Approval exists end to end.** `POST /api/announcements/:id/approve` and `/:id/reject` (reject takes an optional `note`, max 2000
  characters, validated with Zod) and a votes list, quorum-aware, in `api/src/routes/announcements.ts`. The web UI for it is only on
  the announcement detail page, `web/src/app/(app)/announcements/[id]/page.tsx` (the "Approve & send" and reject buttons, and an
  approval banner for status `pending_approval`).
- **The dashboard has no approval card.** `web/src/app/(app)/dashboard/page.tsx` mentions `pending_approval` only for channel
  status. The PRD's "Approval needed" card at the top of the mobile dashboard (section 37.2) does not exist yet.
- **Partner questions exist.** `GET /api/conversations?status=open` lists open items; the detail page has a reply textarea and
  `handleReply` (`conversations/[id]/page.tsx`).
- **Responsiveness is thin.** The app pages are styled with inline styles and have no responsive Tailwind classes and no media
  queries (`globals.css` has none). `AppShell.tsx` already switches to an off-canvas sidebar below 768px. Tailwind 3.4 is installed,
  so responsive utility classes are available without a new dependency. Next.js 15 supplies the default viewport meta tag.
- **Approval is a plan feature.** Starter has no approval workflow (CLAUDE.md pricing table), so a Starter org never has a pending
  approval; the "needs you" list must handle an empty approval section.

## Requirements

1. **No sideways scroll.** At 375px and 390px wide, the dashboard, announcement list, announcement detail, conversations list and
   detail, and reminders detail have no horizontal page scroll and no overlapping or clipped controls.
2. **Needs you first.** Below 768px the dashboard shows a "Needs you" section at the top. It lists announcements with status
   `pending_approval` (title, who submitted it, how long ago, Preview, Approve, Reject buttons) and conversations with status
   `open` (who, a one-line snippet, time, Reply). With nothing waiting it shows a short empty message, not a blank gap.
3. **Recent sends.** Below that, recent announcements show sent time, delivered count and confirmed count, linking to the detail.
4. **Approve and reject on the detail page.** At phone width the approval banner sits above the fold, the full message preview is
   readable without sideways scroll, and Approve and Reject are each reachable with one tap. Reject asks for an optional short note
   (the existing 2000-character limit) before sending.
5. **Previews collapse.** The per-platform preview panel becomes an accordion below 768px, one platform open at a time, collapsed
   by default except the first.
6. **Reply.** The conversation detail shows the partner's message above a full-width plain-text reply box, with Send reachable
   while the keyboard is open. No rich-text controls on mobile.
7. **Confirmation progress.** The confirmed, needs-extension and no-response counts on the reminder and announcement detail
   pages are readable at 375px without scrolling sideways (tables become stacked rows, or scroll inside their own container).
8. **Tap targets.** Every control in requirements 2 to 6 is at least 44px high and 44px wide on a phone.
9. **Desktop unchanged.** At 768px and wider, these pages look and behave as they do today. Nothing is removed.
10. **Light and dark.** Everything new or changed renders correctly in both modes: colours come from the existing CSS variables or
    classes, not new hardcoded values.
11. **Degraded pages stay safe.** Channel setup, Auto-pilot, the Developer API and API health pages need not be redesigned, but at
    phone width they must not crash, overflow the viewport, or hide their primary action (PRD 45.8 "mobile-degraded").
12. **Tests.** Logic added for requirements 2 and 3 (which items count as "needs you", ordering, empty states) is a plain function
    with a unit test. The golden path for approve, reject and reply is checked in a browser at 375px and 390px, in both modes, and
    the result is saved under `notes/`.

## Design

**Approach.** Use Tailwind responsive utility classes (`md:` and up for desktop) on the in-scope pages, replacing the inline layout
styles that block media queries. No new UI framework or dependency. Shared pieces (a "Needs you" list, an accordion for previews)
are small components under `web/src/components/`.

**Data.** No schema change, no migration. The dashboard fetches the announcement list and filters to `pending_approval` in the web
app, and fetches open conversations with the existing `status=open` filter. If the announcement list proves too heavy to filter
client-side, an `status` filter on the list route is a small api change, and then api and web are released together.

### Data
None new.

### Interfaces
- Routes: existing only (`/approve`, `/reject`, `GET /conversations?status=open`, announcement list). No new routes, no new env vars.
- UI wording in plain language (CLAUDE.md): "Needs you", "Approve", "Reject", "Reply", "Waiting for approval". No "ack", no "variant".
- Supported devices for the checks: 375px and 390px wide, current Safari on iOS and Chrome on Android (the proposed default from
  the intent).

## Policy check
+----------------+--------+--------------------------------------------------------------------------------------------+
| Policy         | Result | Note                                                                                       |
+================+========+============================================================================================+
| Consistent     | pass   | Sections 37.2 and 45.8. Departure: push notifications (37.3), PWA install and biometric    |
| with           |        | re-confirm (37.4) are out of this unit.                                                    |
| SAAS_PRD.md    |        |                                                                                            |
| (or the        |        |                                                                                            |
| departure is   |        |                                                                                            |
| stated)        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Locked stack   | pass   | Next.js 15 and Tailwind already in use. No ADR needed.                                     |
| and accepted   |        |                                                                                            |
| ADRs not       |        |                                                                                            |
| contradicted,  |        |                                                                                            |
| or a new ADR   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md      | pass   | Wording listed above. No send logic changes.                                               |
| product rules  |        |                                                                                            |
| hold (plain    |        |                                                                                            |
| language, env  |        |                                                                                            |
| gate, UTC, one |        |                                                                                            |
| variant per    |        |                                                                                            |
| platform)      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Layering:      | n/a    | No api change expected.                                                                    |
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
| Tenant         | pass   | Only existing org-scoped routes are called.                                                |
| isolation: no  |        |                                                                                            |
| query can      |        |                                                                                            |
| return another |        |                                                                                            |
| org's rows     |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Secrets stay   | pass   | No new env var.                                                                            |
| out of code,   |        |                                                                                            |
| logs, images,  |        |                                                                                            |
| telemetry; new |        |                                                                                            |
| env vars in    |        |                                                                                            |
| .env.example   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| API contract   | pass   | No contract change unless the list filter is added; if so, release together.               |
| change: api    |        |                                                                                            |
| and web        |        |                                                                                            |
| released       |        |                                                                                            |
| together       |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md,     | flag   | PRD Phase 2 box "Mobile-responsive dashboard" should be ticked and section 37 amended to   |
| deploy docs    |        | say push and biometrics are deferred; regenerate `SAAS_PRD.html` (CI gate).                |
| and the PRD    |        |                                                                                            |
| updated in     |        |                                                                                            |
| this unit      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Decision made  | no     | Choosing Tailwind responsive classes is within the locked stack.                           |
| or changed     |        |                                                                                            |
| (write the ADR |        |                                                                                            |
| now)           |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+

## Flagged concerns
- **Approval card scope.** The PRD shows the approval card on the dashboard, but only the detail page has approval UI today. The
  spec adds the card (requirement 2). If you would rather keep approval on the detail page only for this unit, drop requirement 2's
  approval half; recent sends and open questions would still ship.
- **Inline styles.** Moving layout from inline styles to classes touches many lines on the dashboard (768 lines) and is where
  desktop regressions would come from; requirement 9 and the browser check at desktop width guard it.

## Open questions resolved
- Push, PWA install, biometrics in this unit? -> No. Deferred to later units (recommended default from the intent).
- Is there an approval workflow today? -> Yes, api and detail-page UI exist; only the dashboard card is missing.
- Supported widths and browsers? -> 375px and 390px, Safari on iOS and Chrome on Android (recommended default).
- How is "ready" judged? -> Accepted as proposed on 2026-11-29 (the owner accepted the spec without objecting). Proposed: both. The author checks at 375px and 390px in a desktop browser's device mode and
  saves screenshots to `notes/`; the owner confirms once on a real phone after the last PR.

## Out of scope
- PWA install, offline mode, browser push notifications, biometric re-confirmation.
- A mobile composer, channel setup, Auto-pilot configuration, Developer API and API health redesign.
- Any change to approval rules, quorum or escalation.

## Corrections found while planning (2026-11-29)

Reading the pages for the plan showed two requirements assumed things the code does not have. They are corrected here, as proposals
that the owner confirms by approving the plan.

- **Requirement 5 (previews collapse into an accordion).** The per-platform preview panel exists only in the composer
  (`announcements/new/page.tsx`), which stays desktop-first. The announcement detail page, where approval happens, shows the message
  body and a delivery row per channel, not platform previews. Proposed: requirement 5 becomes "on the approval screen the full
  message body is readable at phone width, and the per-channel rows stack without sideways scroll". The accordion is dropped; a
  platform preview on the approval screen would be a new feature and belongs in its own unit.
- **Requirement 7 (confirmation progress).** The confirmed and no-response tiles live on `reminders/[id]/page.tsx` (the
  "Acknowledged" count) and `analytics/acknowledgments/page.tsx`, not on the announcement detail page. Proposed: requirement 7
  covers `reminders/[id]` and the delivery rows on the announcement detail page; the analytics page is mobile-degraded (PRD 45.8).
