---
stage: intent
status: draft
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
- A few built-in fields exist too (`{{partner_name}}`, `{{org_name}}`, `{{sender_name}}`, `{{space_name}}`, `{{deadline}}`). Only the
  per-channel send path fills any of them in. The main send path sends the text as written, so a normal announcement most
  likely goes out with the placeholder still in it. The email subject is not filled in on either path.
- A partner record holds one name, so there is no first name unless the operator defines one.
- `SAAS_PRD.md` §28 describes other names (`{{partner.name}}`, `{{partner.custom.tier}}`) and yellow highlighting in the editor.
  The code uses `{{name}}`-style names. The two disagree.

## Proposed outcome
- An operator writes any `{{name}}` they can think of in a message, and it works. The composer notices each name the message
  uses and asks, in plain words, where its value comes from:
  - **a saved field of the receiver** (the fields they defined in Settings, filled by hand or by CSV): different for each receiver;
  - **one value for this message** (typed there and then): the same for everyone, and different next time;
  - **a built-in** (the receiver's name, the organisation, the sender, the Space, the date).
  A name with no source is shown as needing one, so nothing goes out half filled.
- The operator can define receiver fields whenever they like, and fill their values for many receivers at once (a CSV with
  extra columns, or by hand).
- Every message that goes out, on every send path and for every platform, has its fields filled in for that receiver. This
  includes the title, the body and the email subject.
- The operator inserts or checks a field from a short list in plain words, and sees what the message looks like for a real
  receiver before sending.
- A field with no value for some receiver never goes out as a raw `{{...}}`. The operator is told before sending which
  receivers lack a value and what they will get instead.
- There is one agreed set of built-in names, written down.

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
- [ ] Which writing do we keep: the code's (`{{partner_name}}`) or the PRD's (`{{partner.name}}`, `{{partner.custom.tier}}`)?
  Owner: Obinna. Recommendation: keep the code's, with the operator's own fields written the same way (`{{renewal_date}}`),
  and update the PRD to match, so no saved message breaks.
- [ ] A first name: should it be a built-in? A partner record holds one name. Owner: Obinna. Recommendation: no built-in; the
  operator defines `first_name` like any other field, and the CSV import can fill it. We may offer to create it for them.
- [ ] When a value is missing, what does the receiver get? Owner: Obinna. Recommendation: an optional fallback written in the
  field, such as `{{first_name|there}}`; with no fallback it is blank, and the composer warns before sending.
- [x] (owner, 2026-12-27: yes, an operator can define any name, including values for one message) Should an operator also be able to
  set a value for one message only?
- [ ] For one message, may the values differ per receiver (an upload with one row per receiver for this send only)? Owner: Obinna.
  Recommendation: not in this unit. Saved receiver fields cover per-receiver values; a per-send upload comes after.
- [ ] Do reminders get the same filling? Owner: Obinna. Recommendation: yes if it is the same code path, otherwise a follow-up.

## Acceptance
- An operator defines a field, fills it for two email receivers from one CSV, types a second name that is used only for this message, and a test announcement arrives with each receiver's own value and the shared value in the subject and body.
- The composer inserts a field, shows a real receiver's values in the preview, and warns about a receiver with no value.
- An unknown or empty field never reaches a receiver as `{{...}}`.
