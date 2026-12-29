---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-23
---

# Spec: Stop or change a scheduled message, and choose a time zone with a modern date and time picker

A scheduled announcement gets a Stop button that works and an Edit that takes it back to a draft, and a stopped or edited message
can no longer go out at its old time (today a cancelled scheduled message would still send, see below). Every place that sets a date
and time uses one new picker with a calendar, a time field and a time zone choice that starts on the person's own zone. What is
stored stays UTC, and schedule and deadline times are shown with their zone.

## Requirements

Stop and change
1. On an announcement whose status is `scheduled`, a person who may operate the Space sees **Stop sending** and **Edit**. Today the
   button is keyed on the status `approved`, which no announcement has, so it never shows.
2. **Stop sending** sets the announcement to `cancelled` (existing `POST /api/announcements/:id/cancel`), releases its credit holds,
   and removes its queued job. A stopped announcement never sends.
3. **Edit** calls a new `POST /api/announcements/:id/unschedule`: the status goes back to `draft` with `sendAt` kept, credit holds are
   released, the queued job is removed, and the delivery rows and confirmation rows that were prepared for the scheduled send are
   removed. The person then lands in the composer on that draft. Sending it again goes through the same approval, checks and
   credit holds as a new message.
4. Only `scheduled` announcements can be stopped or edited this way; any other status answers 400 with a plain reason. A caller who
   may not operate the Space gets 403 (ADR 0028). Another organisation's announcement is 404.
5. The worker never sends a live announcement that is `draft`, `pending_approval` or `cancelled`, and does not send a `scheduled`
   one more than a minute before its `sendAt`. The per-channel jobs of a local-time send apply the same guard. This holds even if a
   queued job was not removed (the API removal is best effort, the guard is the backstop). Test sends are not affected.
6. Scheduled sends are queued under a job id that names the announcement and its send time, so the API can find and remove exactly
   that job.

Date and time picker
7. A `DateTimePicker` component, used wherever a date and time is set: the composer's send time, the request-confirmation deadline,
   the reminder deadline, approval availability ("Available again from") and legal hold ("Hold from", "Hold to"). Nothing else
   changes, and no `datetime-local` input remains in `web/src`.
8. The picker shows a calendar, a time field and a time zone choice. The zone starts on the browser's zone; a choice is remembered in
   the browser and starts the next picker. The picker says the zone in words and shows the same moment in UTC.
9. The picker's value is an ISO UTC string (or empty). The composer, the reminder form and the settings pages keep that string in
   state and send it as is, so what the API receives is always UTC. A saved time is shown in the picker in the chosen zone.
10. A wall time in a zone is converted to UTC correctly across daylight saving: a time that does not exist (the hour skipped in
    spring) moves forward to the next valid time and says so; a time that exists twice (the hour repeated in autumn) uses the first.
11. A schedule or deadline that is in the past is refused by the picker with a plain message where the form already refuses it, and is
    not made more permissive than today.
12. Where a schedule or deadline time is shown (the announcement page, the announcements list, the reminders list and page, a
    confirmation deadline), it is shown with its zone name, in the viewer's own zone.

Release and checks
13. `SAAS_PRD.md` (scheduling, the picker, time zones, stopping and editing a scheduled send) says what is built.
14. Tests: the status guard in the worker (fails on today's code for a cancelled scheduled message), unschedule and cancel (status,
    holds, rows, job removal, roles, organisation), the picker's conversion including daylight saving and the zone memory, and each
    page that uses the picker.

## Design

Today `cancelAnnouncement` only changes the status and releases holds. The announcement is queued once, with `delay`, by
`dispatchAnnouncement`, and `processAnnouncement` in the worker reads the announcement and sends without looking at its status. So a
message stopped through the API (or, once the button shows, through the page) would still go out when its time comes. The worker
guard is therefore part of this unit, not an extra.

Stopping and editing share a service function pair in `api/src/services/announcement.ts`: `cancelAnnouncement` (extended) and
`unscheduleAnnouncement` (new). Both call a small `removeScheduledJob(announcementId, sendAt)` in `dispatcher.ts`, which looks up
the job by its id and removes it if it is still waiting; a missing job is not an error. `unscheduleAnnouncement` also deletes the
announcement's `delivery_log` rows and `announcement_acks` rows (none has been sent: a `scheduled` message has not started), so a
changed recipient list or message cannot leave stale rows that the worker's `channelsToSendTo` would read.

The picker is `web/src/components/DateTimePicker.tsx`. It uses `react-day-picker` for the calendar (the library the shadcn
calendar uses; approved by the owner) and our own time field and zone list (`Intl.supportedValuesOf('timeZone')`). The conversion
lives in `web/src/lib/zoned-time.ts`: `zonedToUtc(wall, zone)` and `utcToZoned(iso, zone)`, built on `Intl.DateTimeFormat` with the
offset found by iteration, so there is no time zone package. The last zone is kept in `localStorage` under one key.

### Data
No migration. `announcements.send_at` stays `timestamptz` in UTC. No new column for the zone (the intent's decision: browser zone,
a choice per picker, remembered in the browser).

### Interfaces
- `POST /api/announcements/:id/unschedule` -> `{ status: 'draft' }`; no body. Errors: 404, 403, 400 "Only a scheduled announcement can be
  changed this way." Logs `announcement.unscheduled`.
- `POST /api/announcements/:id/cancel` unchanged in shape; now also removes the queued job.
- `dispatchAnnouncement(id, env, delay, sendAtMs?)`: for a live send with a delay the job id is `send:live:<id>:<sendAtMs>`.
- Worker `processAnnouncement` and `processChannelDispatch`: guard described in requirement 5.
- Web: `<DateTimePicker value onChange label min? />`; `fmtDatetimeZone(iso)` in `web/src/lib/fmt.ts` ("Jan 5, 2:30 PM GMT+1"); the announcement
  page buttons "Stop sending" and "Edit"; the composer already loads a draft by `draftId` (DEV-154), so Edit opens
  `/announcements/new?draftId=<id>`.
- Plain wording: "Stop sending" with a one-line confirmation ("This message will not be sent."), "Edit" ("Takes it back to a draft. You
  send it again when it is ready."), "Time zone".

## Policy check
+------------------------------+--------+------------------------------------------------------------------------------+
| Policy                       | Result | Note                                                                         |
+==============================+========+==============================================================================+
| Consistent with SAAS_PRD.md  | pass   | PRD 8.x scheduling is extended; CLAUDE.md's "cancellation applies to         |
| (or the departure is stated) |        | scheduled announcements" is what the code does, the page was wrong           |
+------------------------------+--------+------------------------------------------------------------------------------+
| Locked stack and accepted    | pass   | One front-end library is added with the owner's yes; no stack layer changes  |
| ADRs not contradicted, or a  |        |                                                                              |
| new ADR                      |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| CLAUDE.md product rules hold | pass   | `send_at` stays UTC; the browser converts before the request; test sends     |
| (plain language, env gate,   |        | skip the guard                                                               |
| UTC, one variant per         |        |                                                                              |
| platform)                    |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| Layering: routes HTTP only,  | pass   | New logic in the service; delivery and confirmation row deletes are          |
| services logic, repositories |        | repository functions that take `orgId`                                       |
| queries                      |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| Migrations have a working    | n/a    | No migration                                                                 |
| DOWN and replay on an empty  |        |                                                                              |
| database                     |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| Tenant isolation: no query   | pass   | The announcement is read with `orgId` first; row deletes are by that         |
| can return another org's     |        | announcement id after that check                                             |
| rows                         |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| Secrets stay out of code,    | pass   | No new variable                                                              |
| logs, images, telemetry; new |        |                                                                              |
| env vars in .env.example     |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| API contract change: api and | pass   | New route; the page calls it, so api, web and worker are released together   |
| web released together        |        | (the worker guard)                                                           |
+------------------------------+--------+------------------------------------------------------------------------------+
| CLAUDE.md, deploy docs and   | pass   | PRD updated; no deploy doc change                                            |
| the PRD updated in this unit |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+
| Decision made or changed     | no     | A library choice is not an architecture decision                             |
| (write the ADR now)          |        |                                                                              |
+------------------------------+--------+------------------------------------------------------------------------------+

## Flagged concerns
- A local-time send (`localTimeSend`) fans out per channel when its time comes and the status becomes `sending`. From then on it cannot
  be stopped by this feature; the Stop button is for `scheduled` only. Stopping a send in progress is out of scope.
- An announcement stopped before this release, whose queued job still exists, is covered by the worker guard once the worker is
  released; until then the old behaviour (it would send) stands. The owner should release the worker with the api.

## Open questions resolved
- How does a person change a scheduled message? -> Edit takes it back to a draft (accepted).
- Where does the default zone come from? -> The browser's zone, a choice per picker, remembered in the browser (accepted).
- Calendar: build or add a library? -> `react-day-picker` for the calendar only (accepted).
- Which places count? -> Every current date-and-time input, listed in requirement 7 (accepted).
- Local-time send? -> Unchanged (accepted).

## Out of scope
- A saved per-person or per-organisation time zone (a later unit).
- Stopping a send that has started, and editing a scheduled message in place.
- The reminders rebuild (max sends, edit, full editor, a time zone per reminder), which follows and reuses the picker.
- Date inputs that are not a date and time (none exist today).
