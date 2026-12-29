---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-23
---

# Spec: Reminders you can understand, edit and write properly

A reminder gets a time zone, an edit screen, and the same message editor and live preview as an announcement. The form explains each setting in a plain sentence ("Stop reminding a person after __ reminders"). The reminder message is turned into each platform's own formatting when it is sent, so the preview shows what recipients get. Nothing is resent when a reminder is saved; a change applies from the next round.

## Requirements
1. A reminder stores a time zone (`time_zone`, an IANA name such as `Africa/Lagos`). New reminders get the zone chosen in the picker; existing reminders read as `UTC` until edited.
2. The create form uses the DEV-158 date and time picker for the deadline and shows the zone next to it. The deadline is saved in UTC and shown with its zone (`fmtDatetimeZone`) on the reminder page and list.
3. The create form has no "Max sends" or "hours" wording. The repeat setting reads "Remind every __ hours" with one sentence under it ("Until the deadline, or until everyone has confirmed."). The limit reads "Stop reminding a person after __ reminders" with one sentence under it ("Default 10, most 100. This stops a person from being reminded for ever.").
4. `PATCH /api/reminders/:id` changes `title`, `message`, `intervalHours`, `deadlineAt` (or clears it), `maxSends`, `timeZone`, `attachmentUrls` and the recipients (`channelIds`, `audienceIds`). It applies only to an `active` or `paused` reminder; an `ended` reminder answers 409 with "This reminder has ended and cannot be changed."
5. A change applies from the next round: saving never sends, never resets `send_count` for existing recipients, and never changes a reminder's status.
6. Recipients: ones added start with `send_count` 0 and status `pending`; ones removed are deleted from `reminder_targets` and receive nothing further; ones kept keep their counts and confirmations. The originating announcement (`announcementId`) cannot be changed, and the recipient rules for a reminder tied to an announcement (only channels that received it) still hold.
7. Changing `intervalHours` replaces the repeating queue job: the old repeatable (keyed by the old interval) is removed and a new one added, so a reminder never has two schedules. If the reminder is `paused` only the database changes and `resume` adds the job with the current interval.
8. Editing requires the caller to be allowed to send in the reminder's Space (ADR 0028 operator or above); a drafter or viewer gets 403. A read-only organisation (`readOnlyMessage`) gets 402, as create does.
9. Every edit writes the activity log entry `reminder.updated` with the changed field names (not their values).
10. The reminder page has an "Edit" button for active and paused reminders. It opens the same form as create, filled in, with the heading "Edit reminder" and the button "Save changes". An ended reminder shows no Edit button.
11. The create and edit form use the same message editor, toolbar and live preview per platform as the announcement composer, extracted into shared components used by both pages (not copied). The form leaves out campaigns, approval, link tracking, requesting confirmation and scheduling for later, and its headings say "Reminder" (for example "Reminder message", "Who gets this reminder").
12. The recipient picker is the same `SendToPicker` the composer uses, and the reminder shows how many recipients and how many have confirmed.
13. The worker formats the Markdown message for each platform (Slack, Telegram, Discord) with a deterministic converter, with no AI call and no credit use, and sends the attachments. Platforms the worker cannot send to are listed as "not supported for reminders yet" in the form's recipient step instead of being skipped silently.
14. The worker reads `message`, `title`, `interval_hours`, `max_sends`, `deadline_at` and `attachment_urls` from the database at each round, so an edit takes effect on the next round without redeploying a job.
15. The migration `0113` adds `time_zone text not null default 'UTC'` and `attachment_urls text[] not null default '{}'` to `reminder_configs`, with a working DOWN, and replays on an empty database.
16. The web lint ceiling (209) and duplicate threshold do not rise; extracting the editor from the 3,100-line composer lowers them if warnings go away.

## Design
Flow for an edit: web form → `PATCH /api/reminders/:id` (route: HTTP and Zod only) → `reminder-update` service (checks status, role, recipients, queue) → repository functions (`updateReminderConfig`, `replaceReminderTargets`, each taking `orgId`) → queue replacement → activity log. The worker reads the row fresh each round.

Web: the composer's inline editor (toolbar, textarea, AI Write button hidden for reminders, character-limit bars) and the live preview panel (platform tabs, `renderMarkdownPreview`) move into `web/src/components/MessageEditor.tsx` and `MessagePreview.tsx`. The composer imports them, so announcement behaviour does not change. The reminder `new` and `[id]/edit` pages are one `ReminderForm` component used with an optional existing reminder.

### Data
- `reminder_configs.time_zone text not null default 'UTC'` and `attachment_urls text[] not null default '{}'` (migration `0113_reminder_time_zone_attachments.sql`, UP and DOWN). Mirrored in `api/src/db/schema.ts` and `worker/src/db/schema.ts`.
- `deadline_at` stays `timestamptz` in UTC; `send_at` rules are unchanged. Nothing about `env` changes: reminders go to the channels selected, and the existing test/production gate in the sender path still applies.

### Interfaces
- `PATCH /api/reminders/:id`, Zod body: `title` 1–200, `message` min 1, `intervalHours` int 1–720, `deadlineAt` ISO datetime or `null`, `maxSends` int 1–100, `timeZone` a valid IANA name, `attachmentUrls` array of URLs, `channelIds`/`audienceIds` arrays of uuids. All optional, at least one required. Returns `{ reminder, targets }`. Errors in plain English: 402 read-only organisation, 403 not allowed in this Space, 404 not found, 409 ended.
- `POST /api/reminders` gains `timeZone` and `attachmentUrls` (optional, defaults `UTC` and none).
- `GET /api/reminders/:id` returns the new fields.
- Queue: job `reminder:<id>` repeating `every` interval; an interval change removes the old repeatable and adds a new one.
- Wording: "Reminder", "Remind every __ hours", "Stop reminding a person after __ reminders", "Who gets this reminder", "Save changes", "Edit reminder". No "Max sends", "ack" or "interval".
- Env vars: none. Release: api, web and worker together (the worker reads new columns and the API contract grows); migration `0113` runs before the new api and worker start.
- PRD: update `SAAS_PRD.md` §21.9 (time zone, edit, attachments, plain wording) and regenerate the HTML.

## Policy check
+------------------------------------+--------+------------------------------------------------------------------------+
| Policy                             | Result | Note                                                                   |
+====================================+========+========================================================================+
| Consistent with SAAS_PRD.md (or    | pass   | §21.9 says per-platform formatting is automatic; this makes it true.   |
| the departure is stated)           |        | "Start time: future date" is not built (out of scope).                 |
+------------------------------------+--------+------------------------------------------------------------------------+
| Locked stack and accepted ADRs not | pass   | Hono, Drizzle, BullMQ unchanged.                                       |
| contradicted, or a new ADR         |        |                                                                        |
+------------------------------------+--------+------------------------------------------------------------------------+
| CLAUDE.md product rules hold       | pass   | Deadline stored in UTC. One rendering per platform, fanned out to that |
| (plain language, env gate, UTC,    |        | platform's channels.                                                   |
| one variant per platform)          |        |                                                                        |
+------------------------------------+--------+------------------------------------------------------------------------+
| Layering: routes HTTP only,        | pass   | New `reminder-update` service; repository functions take `orgId`.      |
| services logic, repositories       |        |                                                                        |
| queries                            |        |                                                                        |
+------------------------------------+--------+------------------------------------------------------------------------+
| Migrations have a working DOWN and | pass   | Two additive columns with defaults.                                    |
| replay on an empty database        |        |                                                                        |
+------------------------------------+--------+------------------------------------------------------------------------+
| Tenant isolation: no query can     | pass   | Every new repository function filters by `orgId`; recipients are       |
| return another org's rows          |        | checked against the reminder's Space.                                  |
+------------------------------------+--------+------------------------------------------------------------------------+
| Secrets stay out of code, logs,    | pass   | No new variables. Activity log records field names only.               |
| images, telemetry; new env vars in |        |                                                                        |
| .env.example                       |        |                                                                        |
+------------------------------------+--------+------------------------------------------------------------------------+
| API contract change: api and web   | pass   | Release api, web and worker together; migrations first.                |
| released together                  |        |                                                                        |
+------------------------------------+--------+------------------------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD | pass   | PRD §21.9 and its HTML.                                                |
| updated in this unit               |        |                                                                        |
+------------------------------------+--------+------------------------------------------------------------------------+
| Decision made or changed (write    | no     | Formatting at send reuses the existing per-platform rule; no new       |
| the ADR now)                       |        | architectural decision.                                                |
+------------------------------------+--------+------------------------------------------------------------------------+

## Flagged concerns
- **Formatting happens in the worker, not by AI.** Announcements are formatted by an AI step (`formatForPlatform`) and stored as variants. A reminder repeats many times, so calling AI each round would cost credits and give different text each time. This spec converts Markdown deterministically at send. Unit E (optional AI formatting) can later offer AI for reminders too. Decision for the owner if they want AI formatting on reminders now.
- **Platforms.** Today the worker sends reminders only to Slack, Telegram and Discord; other platforms are skipped without telling anyone. This spec lists them as unsupported in the form rather than building more senders.
- **Extraction risk.** Moving the editor out of the 3,100-line composer touches the announcement flow. Mitigation: the composer keeps its tests, and the browser walk-through covers both forms.
- Issue #528 (missing role checks on other routes) is separate; this unit adds the check only to the new edit route.

## Open questions resolved
- Store a time zone per reminder? -> Yes, a `time_zone` column.
- Time-of-day schedule? -> No, keep "every N hours".
- What may be edited after the first send? -> Title, message, interval, deadline, limit, recipients (added start at zero, removed stop); not the originating announcement; ended is read-only.
- How far does "like announcements" go? -> Same editor, toolbar, live preview, attachments and recipient picker; no announcement-only extras.
- Keep the limit as a number? -> Yes, explained in one sentence.

## Out of scope
- A start time in the future ("start later") and a daily time-of-day schedule.
- Sending reminders to platforms other than Slack, Telegram and Discord.
- AI formatting of reminders (unit E).
- Fixing role checks on other routes (#528).

## Owner decisions
Accepted on 2026-12-23 with the recommendations as written: deterministic formatting in the worker (no AI for reminders), unsupported platforms listed in the form, shared editor extraction, no future start time.
