---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-26
branch: feat/dev-168-compose-who-gets-this
---

# Plan: A clearer "Who gets this" on the new announcement page

We restyle the part of the announcement page that chooses who gets the message into one finished card, with a segmented
choice, a searchable channel list with platform dots, and a short sender row. We show the Space once, shorten the message
box, and put a one-line summary and the reason for a disabled button beside the main button. The reminder form shares the
picker, so it gets the same look. It ships as one pull request, checked in a browser on the Compose, Preview and Confirm
pages and on the reminder form.

## Execution detail

### Files that change
- `web/src/lib/send-summary.ts` (new): pure function that turns the choice and the channel counts into the summary line.
- `web/src/components/SendToPicker.tsx` (modified): segmented control (real radio inputs kept, styled as joined buttons) and audience rows.
- `web/src/components/send-to/ChannelSearch.tsx`, `PickedRow.tsx` (modified): search first, platform-dot rows with audience tags, one footer line.
- `web/src/components/send-to/RecentRow.tsx` (modified): matching chip style.
- `web/src/components/SendThrough.tsx` (modified): the short "send as" row.
- `web/src/components/WhoGetsThis.tsx` (new): the card that holds the picker and the sender row, so `page.tsx` only swaps one element.
- `web/src/app/(app)/announcements/new/page.tsx` (modified): use the card, show the Space once, `rows={10}` on the editor, summary and disabled reason beside the button.
- `web/src/components/ReminderForm.tsx` (modified only if the card needs a prop there).
- `web/src/__tests__/send-summary.test.ts`, `who-gets-this.test.tsx`, `compose-space-once.test.tsx` (new); existing picker tests stay as they are.
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified if the PRD names the old controls).

### Order of work
1. Write the failing tests first: summary line cases, segmented control keeps the radio roles, audience rows, channel footer text, "send as" row only with a choice, Space shown once, editor rows, disabled reason. Verify: `cd web && npx vitest run <new files>` fails for the right reasons.
2. Add `send-summary.ts`. Verify: its test passes.
3. Restyle `SendToPicker`, `ChannelSearch`, `PickedRow`, `RecentRow`, `SendThrough`. Verify: new and existing picker, scale and Telegram tests pass.
4. Add `WhoGetsThis.tsx`; use it in `page.tsx` with the Space-once, 10-row, summary and disabled-reason changes. Verify: Compose tests pass; typecheck clean.
5. Check the reminder form. Verify: its tests pass.
6. Browser walk (light mode): Compose with Everyone, Audiences and Specific channels, search, pick, Preview, Confirm, and the reminder form; check no console errors. Fix what looks wrong.
7. Typecheck, lint (ceiling 204), format, duplicates, full web tests, gitleaks. Update the PRD. Set plan `status: done`.

### Pull requests
One PR, `feat/dev-168-compose-who-gets-this`, closing #717.

### Risks and mitigations
- Styled radios could lose keyboard use or the radio role -> keep real inputs, hide only the dot, show focus ring, tests query by role and name.
- `page.tsx` is over the file-size warning and lint cannot gain warnings -> new code lives in components and `lib`; confirm the lint count does not rise.
- A restyle could hide a picked channel that is not in the first page of results -> keep the picked and known-names logic untouched, covered by the existing scale tests.
- The shared picker changes the reminder form -> walk it in the browser and run its tests.

### Proof
- Tests: `send-summary.test.ts` (requirement 8), `who-gets-this.test.tsx` (3, 4, 5, 6, 7), `compose-space-once.test.tsx` (1, 2, 8 disabled reason); existing `send-to-picker*.test.tsx`, `telegram-bots.test.tsx` (12).
- Manual: browser walk as in step 6; note honestly anything not checked.

## Deviations log
- 2026-12-26: the helper is `web/src/lib/who-gets-summary.ts` (not `send-summary.ts`, which already exists for another page); two more small components, `SendSummaryLine.tsx` and `SpaceChoice.tsx`, make the summary line and the Space-once rule testable.
- 2026-12-26: the sender row keeps the wording "Send Slack messages through" (spec said "as") so the existing Telegram and Slack tests and their label queries stay unchanged; only the note under it is shortened.
- 2026-12-26: the summary names counts, not platforms ("Sending to 3 channels"), because the page does not know the platforms of picked channels.
- 2026-12-26: the disabled reason is only about the title and message; "Choose who gets this" is already the summary text, so it is not repeated.
- 2026-12-26: Audiences mode has no separate one-line summary under its list; the summary beside the main button ("Sending to 2 audiences") carries it.
- 2026-12-26: after the owner looked at the reminder form ("still clumsy", "proper delineation"), the reminder form is grouped into three section cards (The reminder, When, Who gets this reminder) with a new `FormSection.tsx`, uses the same card for who gets it, and the "One from each audience" action is a quiet outlined button instead of a lone link.
- 2026-12-26: owner asked for the units ("hours", "reminders") to sit inside the number boxes of the reminder form; done with a small `WithUnit` wrapper.
- 2026-12-26: owner saw a blank band under the footer of the Compose page: the visually hidden radio inputs of the segmented control were positioned against the page and stretched its scroll height; each segment label is now `position: relative`, with a test.
- 2026-12-26: the message box on Compose is 10 rows via the editor's existing `rows` prop; no test for that (the page has no component test), checked in the browser.
