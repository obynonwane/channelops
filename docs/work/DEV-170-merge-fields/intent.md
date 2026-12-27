---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-27
branch: feat/dev-170-merge-fields
adr: none
implements: []
external_refs: ["#722", "SAAS_PRD.md §28"]
---

# Intent: Fill in each receiver's name and fields in every message

## Problem
An operator wants to write "Hi {{first_name}}, your renewal is on {{renewal_date}}" once and have every receiver get their own
values. The names are the operator's: any field they define, not a fixed list. From reading the code (nothing sent for real yet):
- The operator can already define any field (Settings, Custom fields: a name and a type, kept per Space) and set its value on
  each partner one at a time. Nothing around that is finished:
  - there is no bulk way to fill values: a CSV import reads only name, email, phone, tags and partner name;
  - the composer has no way to insert a field, no preview of a receiver's real values and no warning when a value is missing,
    so the operator must know the exact name, and a typo is sent as written.
- Some names are hardcoded today (`{{partner_name}}`, `{{org_name}}`, `{{sender_name}}`, `{{space_name}}`, `{{deadline}}`). Only the
  per-channel send path fills any of them in. The main send path sends the text as written, so a normal announcement most
  likely goes out with the placeholder still in it. The email subject is not filled in on either path.
- `SAAS_PRD.md` §28 lists a fixed set of variables (`{{partner.name}}`, `{{ack.deadline}}` and others) and yellow highlighting in
  the editor. The owner wants no fixed list at all: the operator names every field.

## Proposed outcome
- There is no fixed list of fields. An operator writes any `{{name}}` they can think of, anywhere in the subject or body, or
  uses no field at all (a message with none is sent exactly as written). The composer notices each name the message uses and
  asks, in plain words, where its value comes from:
  - **a saved field of the receiver** (a field the operator defined in Settings, filled by hand or by CSV): different for each receiver;
  - **one value for this message**, typed there and then: the same for everyone, and different next time.
  A name with no source is shown as needing one, so nothing goes out half filled.
- The operator can define receiver fields whenever they like, and fill their values for many receivers at once (a CSV with
  extra columns, or by hand).
- Every message that goes out, on every send path and for every platform, has its fields filled in for that receiver. This
  includes the title, the body and the email subject.
- The operator sees what the message looks like for a real receiver before sending.
- A field with no value for some receiver never goes out as a raw `{{...}}`. The operator is told before sending which
  receivers lack a value and what they will get instead.
- Messages already saved with the old built-in names keep working, but those names are no longer offered or documented.

## Affected users and systems
- Users: operators and drafters writing announcements; partners receiving them.
- Systems: worker (`processors/announcement.ts`, `processors/channel-dispatch.ts`, `senders/email.ts`), api (preview and
  field routes, `routes/personalization.ts`), web (composer `announcements/new/page.tsx`, `MessageEditor`, Preview page),
  `SAAS_PRD.md` §28 and its HTML. Reminders may share the same filling; to be decided. The custom-field lookup in
  `channel-dispatch.ts` is not limited to the announcement's Space; the spec checks it.
- Governing ADRs: 0028 (a Space's rows stay in the Space), 0032 (a live channel needs an audience).

## Constraints
- Plain language in the UI ("name of the receiver", not "partner_name"). Light mode, app colour variables.
- One variant per platform stays true: fields are filled per receiver after the platform text is rendered, not by rendering per
  receiver (`CLAUDE.md`). Cost and sending speed must not grow noticeably for large audiences.
- A receiver never sees another receiver's values, and a field never reads another Space's data.
- Lint and duplicate ceilings do not rise; every new env var is in `.env.example`.

## Open questions
- [x] (owner, 2026-12-27: yes) Can an operator set a value for one message only?
- [x] (owner, 2026-12-27: no hardcoded fields, the operator names every field, anywhere in the body or none) Fixed list of fields?
- [x] (owner, 2026-12-27: accepted, yes as one source) Every receiver already has a name on their record. Should "the receiver's own name" be a third source for a field, so the
  operator can write `{{first_name}}` or `{{name}}` without typing every name into a CSV? The field name stays the operator's own.
  Owner: Obinna. Recommendation: yes, as one choice among the sources, not as a fixed field name.
- [x] (owner, 2026-12-27: accepted, optional fallback) When a value is missing, what does the receiver get? Owner: Obinna. Recommendation: an optional fallback written in the
  field, such as `{{first_name|there}}`; with no fallback it is blank, and the composer warns before sending.
- [x] (owner, 2026-12-27: accepted, keep working unlisted) Messages saved with the old names (`{{partner_name}}` and the rest): keep them working or stop? Owner: Obinna.
  Recommendation: keep them working as before, unlisted, so no saved message or template breaks.
- [x] (owner, 2026-12-27: accepted, not in this unit) For one message, may the values differ per receiver (an upload with one row per receiver for this send only)? Owner: Obinna.
  Recommendation: not in this unit. Saved receiver fields cover per-receiver values; a per-send upload comes after.
- [x] (owner, 2026-12-27: accepted, yes if the same code path, otherwise a follow-up) Do reminders get the same filling? Owner: Obinna. Recommendation: yes if it is the same code path, otherwise a follow-up.

## Acceptance
- An operator defines a field, fills it for two email receivers from one CSV, types a second name of their own that is used only for this message, and a test announcement arrives with each receiver's own value and the shared value in the subject and body. A message with no fields is unchanged.
- The composer inserts a field, shows a real receiver's values in the preview, and warns about a receiver with no value.
- An unknown or empty field never reaches a receiver as `{{...}}`.
