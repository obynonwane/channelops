---
stage: plan
status: in-progress
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-160-optional-ai-formatting
---

# Plan: AI formatting is a choice, and the customer's own formatting stays

First, the api: a fixed-rules converter makes each platform's Preview from the customer's own text, the format step stops calling the AI, and two new routes let a customer ask for the AI's version and save the version they choose. Second, the web: the Preview step shows the customer's version straight away, adds "Improve ✦" with the two versions side by side, and moves the AI review and send-time suggestion behind "Check my message". Each part is its own pull request, and the second is walked through in the browser before it merges.

## Execution detail

### Files that change
- `api/src/services/format-fixed.ts` (new): `formatFixed(source, platform, title)` with one style per platform.
- `api/src/services/announcement.ts` (modified): `formatAnnouncement` uses the fixed rules; new `improveAnnouncement` and `setPreviewText`.
- `api/src/services/formatter.ts` (modified): the AI formatter stays for `improve`; no other caller.
- `api/src/routes/announcements.ts` (modified): `POST /:id/improve`, `PUT /:id/variants/:platform`; `/format` no longer touches credits.
- `api/src/__tests__/format-fixed.test.ts`, `announcement-improve.test.ts` (new); `ai-credits.test.ts` and any other test that expects the format step to charge or call the AI (modified, each in its own commit with its reason).
- `web/src/lib/api.ts` (modified): `improve`, `setPreviewText`.
- `web/src/components/ImprovePanel.tsx`, `CheckMessagePanel.tsx` (new): the two versions with the choice buttons; the suggestions behind a button.
- `web/src/app/(app)/announcements/new/page.tsx` (modified): Preview step uses the panels; no automatic AI requests.
- `web/src/__tests__/announcement-improve.test.tsx` (new).
- `SAAS_PRD.md` and `SAAS_PRD.html` (modified): "Improve ✦", the AI quota error line, AI formatting rows.
- Lint ceilings and duplicate thresholds only lowered, never raised.

### Order of work
1. Tests first for `formatFixed` for each platform and each kind of formatting, then the converter. Verify: `cd api && npm test -- format-fixed`.
2. `formatAnnouncement` switches to the fixed rules; a test shows it works with no AI key and never builds an AI client. Existing tests that expected AI on format are updated in their own commits. Verify: `cd api && npm test`.
3. `improveAnnouncement` and `setPreviewText` services, then the two routes. Verify: `announcement-improve.test.ts` covers charge, refund, 402, no key, nothing saved, 404, not a draft; typecheck, lint, format:check.
4. PR 1 opened (api only): code review, CI, merge.
5. Web client calls, `ImprovePanel` and `CheckMessagePanel`, and the Preview step change with the automatic AI requests removed. Verify: web tests, typecheck, lint, format:check, build.
6. Browser walk-through on a local stack: write with the toolbar, go to Preview (no AI call made), press Improve ✦ without a key to see the plain message, press it with the AI mocked, choose each version, send a test, press Check my message. Check light mode and the announcement composer's other steps.
7. PRD edits and HTML; plan status `done` in PR 2's last commit. Verify: `python3 build_prd_html.py` leaves no diff.

### Pull requests
1. PR 1 (steps 1 to 4): api only. Gates: api tests green on the local Postgres, lint ceiling not up, CI. No screen changes; the old web keeps working because `/format` keeps its shape.
2. PR 2 (steps 5 to 7): web and PRD. Gates: browser walk-through, CI. Release api and web together.

### Risks and mitigations
- The fixed converter loses or mangles text -> a test for every platform and each kind of formatting, plus text with no formatting and with special characters.
- Existing tests that expect AI on the format step fail -> each is read, updated in its own commit, and listed in the PR.
- The composer grows past its lint ceiling -> new parts are separate components; check the warning count before each push.
- A customer expects the old automatic polish -> the Improve button sits on the Preview step with a plain line of help.
- A stale AI Preview after going back to Compose -> Preview is rebuilt from the source and the step says so.

### Proof
- Tests: requirements 1 to 3 by `format-fixed.test.ts`; 4, 5, 9 and 10 by `announcement-improve.test.ts` and the updated format tests; 6 to 8 by `announcement-improve.test.tsx`; 13 by lint and duplicates.
- Manual: in the browser, preview and send a test with no AI key; compare my version and the improved version for a platform and use each; confirm nothing changed until a choice was made; confirm no AI request is made on entering Preview.

## Deviations log
