---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-27
---

# Spec: Fill in each receiver's name and fields in every message

An operator writes any `{{name}}` in the subject or body. The composer lists each name the message uses and asks where its value
comes from: a saved field of each receiver, the receiver's own name, one value typed for this message, or "not a field, send as
written". At send time every message is filled in for its own receiver on every send path, in the title, body and email subject,
with each value made safe for the platform. A name with no value never leaves a raw `{{...}}` behind, and the operator is warned
before sending which receivers lack a value. A CSV import can fill any saved field in bulk. There is no fixed list of fields.

## Requirements

**Writing a field**
1. A field is written `{{name}}` or `{{name|fallback}}`. `name` is letters, digits and underscores, up to
   50 characters, and is matched without regard to case (`{{Name}}` and `{{name}}` are the same field). Spaces just inside the
   braces are allowed (`{{ name }}`). A fallback is any text without `}`, up to 200 characters.
2. A message with no `{{...}}` is sent exactly as written. Nothing else about such a message changes.

**Where a value comes from (per announcement)**
3. Each announcement stores, per field name, one source: `receiver_field` (the saved field of that name for each receiver),
   `receiver_name` (the receiver's own name), `message_value` (one typed value, up to 1000 characters, the same for everyone) or
   `as_written` (not a field: the text is left exactly as typed). Stored in `announcements.merge_fields`.
4. A name with no stored source is resolved, in this order: a legacy built-in name (requirement 12), a saved field of that name in
   the announcement's Space, and otherwise left as written (unchanged from today).
5. A saved field is a `partner_field_definitions` row of the announcement's Space whose `slug` equals the name. A receiver's value is
   that field's `partner_custom_fields.value` for the receiver's partner. A field of another Space is never read.
6. `receiver_name` is the partner's `name`. A receiver with no partner uses the channel's `name`.

**Filling in (worker)**
7. Both send paths (`announcement.ts` and `channel-dispatch.ts`) fill the title, the body and the email subject for each receiver
   with one shared function, after the platform text is rendered and after the receiver's language text is chosen. One variant per
   platform is unchanged: filling happens per receiver, rendering does not.
8. A value that is empty, missing, or not a number or date where the field says so, becomes the fallback when one is written,
   otherwise blank. The result never contains a `{{...}}` for a name that has a source.
9. Each value is cleaned for its platform before it is inserted: `&`, `<` and `>` are escaped for Slack and Telegram (the same
   escaping the platform renderers use), line breaks inside a value become spaces, and a value is cut at 1000 characters. Email
   text is escaped when it is turned into HTML.
10. The values for all receivers of one send are read once, not once per receiver (one query for the partners' saved values).
11. A receiver never gets another receiver's value, and a Space never reads another Space's fields.
12. The old built-in names (`{{partner_name}}`, `{{org_name}}`, `{{sender_name}}`, `{{space_name}}`, `{{deadline}}`) keep their current
    meaning for messages that already use them, are not offered in the composer and are not documented.

**Composer (web)**
13. When the subject or body contains a field, the compose page shows a card "Fields in your message" with one row per name:
    the name, a choice of source in plain words ("A saved field of each receiver", "The receiver's own name", "One value for this
    message", "Not a field, send as written"), and a text box when "One value for this message" is chosen. A name that matches a saved
    field starts on that field.
14. When the source is "A saved field" and none of that name exists, the row offers "Create this field" (name and type, kept in the Space).
15. A name close to a saved field's name (one letter off) shows "Did you mean {{x}}?" with one click to change it.
16. "Insert a field" next to the message box and the subject lists the Space's saved fields, "The receiver's name" and
    "Create a new field", and writes `{{name}}` at the cursor.
17. A row with no source is marked as needing one, and Preview and Send stay disabled with a plain reason until each name has one.
18. The Preview step shows the message filled in for one real receiver, with a choice of up to three sample receivers.
19. The Confirm step warns, per field, how many receivers have no value and names up to five of them, and says what they will get
    (the fallback, or blank). It never blocks sending.

**Importing receivers**
20. The email and phone channel CSV imports fill a saved field for every column whose header equals a saved field's name in the
    Space (case ignored). Columns that match nothing are listed in the answer as "not used", never create fields, and never fail the import.

**Documentation**
21. `SAAS_PRD.md` §28 (and the HTML) describe the above and drop the fixed variable tables.

## Design

**Shared rule.** The fill rule is small and exists in three apps that cannot import each other, so the same cases live in
`tools/fixtures/merge-field-cases.json` and each app's test runs them, the way `email-sender-cases.json` keeps the sender
address rule in step. The cases cover syntax, fallbacks, case, the order in requirement 4, escaping and the never-raw rule.

**Worker.** A new `worker/src/lib/merge-fields.ts` holds `findFields(text)` and `fillFields(text, receiver, context)`.
`announcement.ts` loads all partner values for the targets once and passes the receiver's values in. `channel-dispatch.ts`
replaces its `resolveVariables` with the same function (legacy names handled inside as requirement 12). `senders/email.ts` is
untouched: the subject arrives filled.

**Api.** `PATCH /api/announcements/:id` and the draft create accept `mergeFields` (Zod: record of name to source, at most 50 names).
A new read route, `GET /api/announcements/:id/fields`, returns for each name in the draft its source, how many receivers have no value, up to five
of their names, and up to three sample receivers with their values. It resolves receivers the way a send would (the recipients
service behind `announcement-recipients.ts`), and the web fills the text locally with its own copy of the rule.

**Web.** `web/src/lib/merge-fields.ts` (rule copy), `FieldsCard.tsx`, `InsertFieldMenu.tsx` and a small client call. The compose
page (over the file-size warning) only wires them in. The card sits under the message box, light mode, app colour variables.
Before the UI is built the compose page and Settings, Custom fields are opened in the browser.

**CSV.** `api/src/routes/import.ts` reads the header row against the Space's field definitions once and upserts values with the
channels it already inserts.

### Data
- Migration `0124_announcement_merge_fields.sql`: UP `ALTER TABLE announcements ADD COLUMN merge_fields jsonb NOT NULL DEFAULT '{}'::jsonb;`
  DOWN drops the column. Not an index or unique change, so no `-- NO TRANSACTION`. The column is also added to
  `api/src/db/schema.ts` and `worker/src/db/schema.ts`.
- No other table changes. `partner_field_definitions` and `partner_custom_fields` are used as they are.

### Interfaces
- `PATCH /api/announcements/:id`, `POST /api/announcements`: new optional `mergeFields: Record<string, { source: 'receiver_field' | 'receiver_name' | 'message_value' | 'as_written'; value?: string }>`.
- `GET /api/announcements/:id/fields`: `{ fields: [{ name, source, missing, missingNames[] }], samples: [{ label, values: Record<string,string|null> }], total }`.
- Import answers gain `unusedColumns: string[]`.
- No new env var, queue or job.

### Role and route matrix
+----------------------------+----------------+---------------+---------+---------+----------+-------------+-----------+
| Route                      | Needs          | No membership | Viewer  | Drafter | Operator | Space Admin | Org Admin |
+============================+================+===============+=========+=========+==========+=============+===========+
| `GET                       | see the        | 404           | allowed | allowed | allowed  | allowed     | allowed   |
| /api/announcements/:id/    | announcement's |               |         |         |          |             |           |
| fields`                    | Space          |               |         |         |          |             |           |
+----------------------------+----------------+---------------+---------+---------+----------+-------------+-----------+
| `PATCH                     | same as        | 404           | refused | allowed | allowed  | allowed     | allowed   |
| /api/announcements/:id`    | editing a      |               |         |         |          |             |           |
| with `mergeFields`         | draft today    |               |         |         |          |             |           |
+----------------------------+----------------+---------------+---------+---------+----------+-------------+-----------+
| email and phone channel    | same as today  | 404           | refused | refused | allowed  | allowed     | allowed   |
| CSV imports                |                |               |         |         |          |             |           |
+----------------------------+----------------+---------------+---------+---------+----------+-------------+-----------+

The first row is added to `announcement-routes-unseen-space.test.ts` (it fails when a route under `/api/announcements/:id` is missing
from its list) and a role test; the second is an existing route with a new optional field, covered by `announcement-patch-unseen-space.test.ts`
and a new case; the third by `role-route-matrix-import.test.ts`. Each is proven both ways (refused below the role, succeeds at it).

## Policy check
+--------------------------------------------+--------+----------------------------------------------------------------+
| Policy                                     | Result | Note                                                           |
+============================================+========+================================================================+
| Consistent with SAAS_PRD.md (or the        | pass   | §28 is rewritten in this unit; it departs from the PRD's fixed |
| departure is stated)                       |        | variable list on purpose (owner, 2026-12-27)                   |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Locked stack and accepted ADRs not         | pass   | 0028 (Space scoping) and 0032 are respected                    |
| contradicted, or a new ADR                 |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+
| CLAUDE.md product rules hold (plain        | pass   | one variant per platform kept: fill after rendering; plain     |
| language, env gate, UTC, one variant per   |        | words in the UI                                                |
| platform)                                  |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Layering: routes HTTP only, services hold  | pass   | the receiver-value read is a repository function with `orgId`; |
| logic, repositories queries                |        | the route calls a service                                      |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Migrations have a working DOWN and replay  | pass   | 0124, additive, with DEFAULT                                   |
| on an empty database                       |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Tenant isolation: no query can return      | pass   | every read takes `orgId` and the Space; test with two orgs     |
| another org's rows                         |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Access: a role-by-route table names the    | pass   | table above                                                    |
| role every changing route needs            |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Secrets stay out of code, logs, images,    | pass   | none added; values are not logged                              |
| telemetry; new env vars in .env.example    |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+
| API contract change: api and web released  | flag   | new field and new route: api, web and worker deploy together   |
| together                                   |        | (worker reads the new column)                                  |
+--------------------------------------------+--------+----------------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated | pass   | PRD §28 and HTML; CLAUDE.md data-model line for                |
| in this unit                               |        | `announcements` if it lists columns                            |
+--------------------------------------------+--------+----------------------------------------------------------------+
| Decision made or changed (write the ADR    | no     | a new column and a rule, not an architectural lock-in          |
| now)                                       |        |                                                                |
+--------------------------------------------+--------+----------------------------------------------------------------+

## Flagged concerns
- **Release order.** The worker reads `announcements.merge_fields`, so the migration must run before the worker is deployed. The
  existing deploy order (migrate, then services) covers it; the PR says so.
- **Text that legitimately contains `{{ }}`** (a developer message showing template code) is caught by the composer: the operator
  picks "Not a field, send as written". A message sent through the api with no sources keeps today's behaviour (unknown names stay as written).
- **Markdown platforms** (Discord, Teams, Mattermost, Rocket.Chat) read Markdown in the text, so a value containing `*` or `_` could
  format the text. Values are inserted as typed; only line breaks and length are cleaned there. Accepted for now.
- **The AI formatter** could reword a message containing `{{ }}`. The fixed formatter is the default and leaves braces alone; the
  plan checks the AI path and, if it can break a field, protects the names before and after formatting.
- **Large audiences.** Requirement 10 keeps one extra query per send. The plan measures a send to a few thousand receivers.
- **Not browser-checked yet.** I could not open the signed-in app for this spec (a fresh browser tab is not signed in); the
  compose page and Custom fields page are looked at before any UI code.

## Open questions resolved
- Writing: keep the code's `{{name}}` style; PRD updated (owner, 2026-12-27).
- First name: no built-in; the operator defines it or uses the receiver's own name as a source (owner, 2026-12-27).
- Missing value: optional fallback `{{name|fallback}}`, else blank, warned in Confirm (owner, 2026-12-27).
- Old names keep working, unlisted (owner, 2026-12-27).
- Different values per receiver for one message: not in this unit (owner, 2026-12-27).
- Reminders: they send through their own path (`worker/src/processors/reminder.ts`), not `channel-dispatch`, so they are a follow-up issue (owner's rule: same filling only if the same path).

## Out of scope
- Reminders, templates and duplicated announcements (they carry the text; a name that matches a saved field picks it up again, the
  sources are not copied), per-send uploads, creating fields from a CSV column, number and date formatting rules beyond display,
  and rewriting the old built-in names.
