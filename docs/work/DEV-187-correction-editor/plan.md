---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: claude
created: 2027-01-01
branch: feat/dev-187-correction-editor
---

# Plan: Send a correction with the composer's editor, formatted for each platform

We add fixed rules that turn the editor's text into Slack, Telegram and Discord formats, and use them when a correction is
sent. The Discord edit is changed to update the message's embed, and "Only edit" stops sending new messages to platforms that
cannot be edited. Then the correction dialog gets the composer's editor, filled with the sent text, and a per-platform preview.
It ships as two pull requests: the worker (no visible change until the web part lands), then the dialog and the docs.

## Execution detail

### Files that change
- `worker/src/lib/correction-format.ts` (new): `toSlack`, `toTelegram`, `toDiscord`.
- `worker/src/senders/discord.ts` (modified): `editDiscordMessage` reads the message and patches its embed description.
- `worker/src/processors/correction.ts` (modified): convert per platform, skip non-editable platforms for `edit`, convert follow-ups.
- `api/src/routes/announcements.ts` (modified only if a length check is needed at send time; reuse existing limits).
- `web/src/components/CorrectionDialog.tsx` (new): editor, method choices, preview rows; `web/src/lib/correction-plan.ts` (new): the preview table.
- `web/src/app/(app)/announcements/[id]/page.tsx` (modified): use the dialog component.
- `SAAS_PRD.md` and `.html` (8.9), plan status.
- Tests: `worker/src/__tests__/correction-format.test.ts`, `correction-processor.test.ts` (extended), `discord-sender.test.ts`
  (extended); `web/src/__tests__/correction-dialog.test.tsx`, `correction-plan.test.ts`.

### Order of work
1. Converters with tests for each rule, escaping, nesting and unmatched markers. Verify: `cd worker && npx vitest run correction-format`.
2. Discord edit: GET the message, patch `embeds` with the new description, keep title and colour, no `content`, forum fallback kept. Verify: sender tests (GET then PATCH body, 404 fallback, failure).
3. Processor: converted text to Slack (update and `confirmBlocks`), Telegram (heading, sanitizer, button), Discord; `edit` skips platforms that cannot be edited; follow-ups use the converter. Verify: processor tests per platform and per method.
4. PR 1 gate: worker typecheck, lint (ceiling held or lowered), format, duplicates, full worker tests, secret scan, `/code-review`.
5. Web: `correction-plan.ts` and `CorrectionDialog.tsx` with `MessageEditor`, wording from the spec, send disabled when empty or unchanged, length message from the API error. Verify: web tests; typecheck, lint, format, duplicates.
6. Browser check on a sent announcement: the dialog opens filled, toolbar works, preview matches the chosen method, light mode, laptop width.
7. End to end locally with the fake Discord: a correction with bold and a link edits the embed and Slack text; the Confirm button remains.
8. Docs: PRD 8.9 and HTML regenerated (`python3 build_prd_html.py` leaves no diff), grid-table check, plan `done`.
9. PR 2 gate as in step 4 for web.

### Pull requests
- PR 1 (steps 1 to 4): converters, Discord embed edit, processor changes. No dialog change, so nothing looks different yet except the fixes.
- PR 2 (steps 5 to 9): the dialog, preview and docs. After merge the owner cuts a tag; no new setting.

### Risks and mitigations
- A converter mangles text (unmatched `*`, nested markers) -> unmatched markers stay literal; tests for each rule; output goes through the Telegram sanitizer.
- Discord edit drops the Confirm button -> a PATCH leaves omitted fields alone; the test asserts `components` is never sent, and step 7 checks it.
- Preview disagrees with the worker (Telegram heading with variables) -> accepted in the spec; the run log records the fallback.
- A long correction fails at the platform -> the spec's length refusal reuses existing limits.

### Proof
- Tests: requirements 4 to 7 and 10 by the worker tests above; 1 to 3 by the web tests; 8 needs no test (shape unchanged) and
  the correct route stays in `announcement-routes-unseen-space.test.ts`.
- Manual: requirement 6 and 7 with the fake Discord; requirement 1 and 2 in the browser.

## Deviations log
- 2027-01-01: step 7 (end to end with the worker and the fake Discord) was not run; the worker and dialog are covered by mocked tests and the dialog was checked in the browser. Listed under "Not verified" in PR 2.
- 2027-01-01: the length check (requirement 9) is done in the dialog, not the api, using the editor's existing limits.
