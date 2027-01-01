---
stage: spec
status: accepted
intent: ./intent.md
author: claude
created: 2027-01-01
---

# Spec: Correct an announcement's title when sending a correction

The correction dialog gets an optional Title field filled with the current title. An edit in place now always carries the
title (the corrected one, or the original when it is unchanged) on every platform that can be edited, and a correction sent
as a new message uses the title instead of "Correction". While reading the code this spec found that an edit today drops the
title on Slack, Mattermost, Teams, Google Chat and Rocket.Chat; that is fixed here because the title field cannot work
without it. After the correction is sent the announcement's saved title is updated.

## Requirements
1. The dialog shows a Title field above the message, filled with the announcement's current title. It can be left alone.
2. A title that is empty or only spaces is refused with a plain message; a title over 200 characters is refused.
3. A title containing `{{` is refused ("A corrected title cannot contain per-partner variables"). The field is not shown when
   the current title contains `{{`; the message can still be corrected.
4. When the title is unchanged, the request carries no title and a correction behaves as it does today, except for
   requirement 6.
5. `POST /api/announcements/:id/correct` accepts an optional `correctedTitle`. It is stored on the correction record.
6. An edit in place on Slack, Mattermost, Teams, Google Chat and Rocket.Chat keeps the title: the edited message is the title
   in the same form the original send used, then the corrected text. This holds whether or not the title changed.
7. An edit in place on Discord sets the embed's title to the current title (corrected when changed). Telegram's heading is
   built from the current title.
8. A correction sent as a new message uses the corrected title in place of "Correction" on Slack, Telegram and Discord, and
   `CORRECTION: <title>` on the other platforms when the title changed. With no title change the wording is as today.
9. Telegram cannot find the messages to edit when the old title had per-partner variables; it sends a new message, as today.
10. After the dispatch finishes, the announcement's `title` and the `title` in each of its variants' payloads are set to the
    corrected title. They are not changed before the dispatch, because the worker rebuilds what was sent from them.
11. The "What will happen" list names the title per platform: "Edited in place, new title" or "Edited in place, title kept"
    for editable platforms, and "New message, with the new title" for the rest. Nothing else changes in the list.
12. Email, SMS, WhatsApp, Line and Viber cannot be edited. A new message carries the corrected title where that platform
    has one; an email's subject is not changed (out of scope).
13. Send is enabled when the text or the title has changed, so a correction can fix only the title.
14. Every changed code path has a test; the Slack and text-platform edits have a test that fails on today's code.

## Design
Data flow: dialog -> `POST /:id/correct` (zod) -> `createCorrection` stores `correctedTitle` -> queue `correction` -> worker
`processCorrection` builds each platform's edit from `correction.correctedTitle ?? announcement.title` -> after the loop it
updates the announcement title and variant titles and marks the correction sent.

Per platform, how the title is placed when a message is edited:

| Platform | Original send | Edit after this unit |
| --- | --- | --- |
| Slack | `*title*` line, blank line, text | same form, corrected text (blocks rebuilt) |
| Telegram | heading from `telegramHeading(title, name line)` | same heading function, current title |
| Discord | embed title, embed description is the text | embed title set, description replaced |
| Mattermost | `#### title`, blank line, text | same form |
| Rocket.Chat | as its sender builds it | same form, read from the sender |
| Teams | title as its own part of the message | text with a bold title line (see concern) |
| Google Chat | title as its own part of the message | text with a bold title line (see concern) |

Components: web `CorrectionDialog`, `correction-plan.ts`; api `routes/announcements.ts`, `repositories/corrections.ts`;
worker `processors/correction.ts`, `senders/discord.ts` (`editDiscordMessage` takes the title), a shared title-line helper.

### Data
Migration `0146_correction_title.sql`: `ALTER TABLE correction_log ADD COLUMN corrected_title text;` (nullable, no default
needed). DOWN drops the column. No `orgId` change; the table already has it. The column is added in one migration and read
by code in the same release; nothing is dropped.

### Interfaces
- Request: `{ correctedSource: string, correctionType?, correctedTitle?: string }` where `correctedTitle` is trimmed, 1 to
  200 characters, and has no `{{`. Response unchanged (201 with `correctionId`, `status`).
- `api.ts` `corrections.send` takes `correctedTitle?`. The api and web are released together (new optional field; an older
  web build simply never sends it, so an api-first rollout is safe).
- Dialog wording: label "Title". Plan lines as in requirement 11. Error: "Enter a title, or leave it as it is."

### Role and route matrix
The correction route's access is unchanged (a Space Operator or above of the announcement's Space; a Space the caller cannot
see answers 404). No new route. The existing `role-route-matrix` row for `POST /api/announcements/:id/correct` stays; a
test sends `correctedTitle` as an operator (allowed) and as a viewer (refused) to prove the new field changes nothing about
access.

## Policy check
+----------------------------------------------------------------------------+--------+--------------------------------+
| Policy                                                                     | Result | Note                           |
+============================================================================+========+================================+
| Consistent with SAAS_PRD.md (or the departure is stated)                   | pass   | 8.9 is updated in this unit    |
+----------------------------------------------------------------------------+--------+--------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR              | pass   | none touched                   |
+----------------------------------------------------------------------------+--------+--------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant   | pass   | one render per platform, not   |
| per platform)                                                              |        | per channel                    |
+----------------------------------------------------------------------------+--------+--------------------------------+
| Layering: routes HTTP only, services logic, repositories queries           | pass   | the title update sits in the   |
|                                                                            |        | worker                         |
+----------------------------------------------------------------------------+--------+--------------------------------+
| Migrations have a working DOWN and replay on an empty database             | pass   | 0146, nullable column          |
+----------------------------------------------------------------------------+--------+--------------------------------+
| Tenant isolation: no query can return another org's rows                   | pass   | route keeps the Space-aware    |
|                                                                            |        | helper                         |
+----------------------------------------------------------------------------+--------+--------------------------------+
| Access: a role-by-route table names the role every changing route needs    | pass   | unchanged, proven by a test    |
+----------------------------------------------------------------------------+--------+--------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in         | pass   | no new variables               |
| .env.example                                                               |        |                                |
+----------------------------------------------------------------------------+--------+--------------------------------+
| API contract change: api and web released together                         | pass   | optional field                 |
+----------------------------------------------------------------------------+--------+--------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                    | pass   | PRD 8.9 and its HTML;          |
|                                                                            |        | CLAUDE.md data model           |
+----------------------------------------------------------------------------+--------+--------------------------------+
| Decision made or changed (write the ADR now)                               | no     |                                |
+----------------------------------------------------------------------------+--------+--------------------------------+

## Flagged concerns
- **Teams and Google Chat look.** Their original messages show the title as a separate card part. An edit cannot rebuild the
  card, so it writes a bold title line above the text. The edited message therefore looks a little different from the
  original, but it no longer loses its title. The alternative is to leave the title out of edits on those two platforms,
  which is what happens today. Decision for the owner: accept the bold line (recommended), or keep the title out there.
- **Existing bug fixed in passing.** Edits today drop the title on Slack, Mattermost, Teams, Google Chat and Rocket.Chat. This
  unit changes that for every correction, including ones that do not touch the title. The PR body says so.

## Open questions resolved
- Which platforms can show a new title on an edited message? -> All seven that can be edited (Slack, Telegram, Discord,
  Teams, Google Chat, Mattermost, Rocket.Chat). Email, SMS, WhatsApp, Line and Viber cannot be edited and get a new message.
- Should a changed title be recorded in history? -> It is kept on the correction record (`corrected_title`). The History
  button shows announcement versions and is unchanged.

## Out of scope
- Changing an email's subject.
- Editing titles that contain per-partner variables.
