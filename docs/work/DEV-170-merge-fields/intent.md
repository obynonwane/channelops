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
An operator wants to write "Hi {{name}}, your deadline is {{deadline}}" once and have every receiver get their own values.
From reading the code (nothing sent for real yet):
- Only the per-channel send path fills `{{partner_name}}`, `{{org_name}}`, `{{sender_name}}`, `{{space_name}}`, `{{deadline}}` and
  custom partner fields. The main send path sends the text as written, so a normal announcement most likely goes out with the
  placeholder still in it.
- The email subject is not filled in on either path.
- The composer has no way to insert a field, no preview of a receiver's real values and no warning when a value is missing, so an
  operator has to know the exact names, and a typo is sent as written.
- There is no first-name field: `{{partner_name}}` is the whole name ("TechPartners Ltd"). A partner record holds only one name.
- `SAAS_PRD.md` §28 describes other names (`{{partner.name}}`, `{{partner.custom.tier}}`) and yellow highlighting in the editor.
  The code uses `{{partner_name}}`. The two disagree.

## Proposed outcome
- Every message that goes out, on every send path and for every platform, has its fields filled in for that receiver. This
  includes the title, the body and the email subject.
- In the composer an operator inserts a field from a short list in plain words, and sees what it looks like for a real receiver
  before sending.
- A field with no value for some receiver never goes out as a raw `{{...}}`. The operator is told before sending which
  receivers lack a value and what they will get instead.
- There is one agreed set of field names, written down.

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
- [ ] Which names do we keep: the code's (`{{partner_name}}`) or the PRD's (`{{partner.name}}`)? Owner: Obinna.
  Recommendation: keep the code's, add `{{first_name}}`, and update the PRD to match, so no saved message breaks.
- [ ] Where does the first name come from? A partner record holds one name. Owner: Obinna. Recommendation: the first word
  of the receiver's name, which the operator can override with a custom field called `first_name`.
- [ ] When a value is missing, what does the receiver get? Owner: Obinna. Recommendation: an optional fallback written in
  the field, such as `{{first_name|there}}`; with no fallback it is blank, and the composer warns before sending.
- [ ] Do reminders get the same filling? Owner: Obinna. Recommendation: yes, in the same unit if it is the same code path,
  otherwise a follow-up.

## Acceptance
- A test announcement to two email receivers with different names arrives with each one's own name in the subject and body.
- The composer inserts a field, shows a real receiver's values in the preview, and warns about a receiver with no value.
- An unknown or empty field never reaches a receiver as `{{...}}`.
