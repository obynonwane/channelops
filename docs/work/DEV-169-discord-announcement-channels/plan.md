---
stage: plan
status: approved
spec: ./spec.md
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-27
branch: feat/dev-169-discord-announcement-channels
---

# Plan: Send to Discord announcement channels

Change the Discord server sync so it also imports announcement channels, prove it with tests (including that sending to one
uses the normal post), and update the product spec lines that say "text channels". One small PR; nothing else changes.

## Execution detail

### Files that change
- `api/src/services/discord-connector.ts` (modified): import channel kinds 0 and 5 through a named constant.
- `api/src/__tests__/discord-connector.test.ts` (modified): announcement channel is imported; voice, stage, forum, category, thread are not; count is right.
- `worker/src/__tests__/discord-sender.test.ts` (modified): sending to a channel id posts to `/channels/{id}/messages` and makes no publish call.
- `SAAS_PRD.md`, `SAAS_PRD.html` (modified): §5.8 table row (line 587) and the Discord row near line 2891 say text and announcement channels.
- `docs/work/DEV-169-discord-announcement-channels/review.md` (new, after review).

### Order of work
1. Extend the existing sync test with an announcement channel (kind 5) and the not-imported kinds; run it and see it fail. Verify: `cd api && npx vitest run src/__tests__/discord-connector.test.ts` fails on the new case.
2. Change the filter in the service. Verify: the same command passes.
3. Add the sender test. Verify: `cd worker && npx vitest run src/__tests__/discord-sender.test.ts`.
4. Update the PRD and rebuild its HTML. Verify: `python3 build_prd_html.py` runs and the HTML shows the new wording.
5. Typecheck, lint (ceilings unchanged), format, duplicates, gitleaks in api and worker. Verify: each exits 0.
6. Set plan `status: done` in the final commit. Verify: file frontmatter.

### Pull requests
One PR carries all steps. The test is written before the fix inside it. Merges once every check is green and `/code-review` is recorded.

### Risks and mitigations
- Not tried against a real server -> the PR says so; the owner can connect a test server later.
- A post stays in the announcement channel until published -> stated in the spec and the PR; separate issue if wanted.
- The existing test name says "text channels (type 0) and ignores others" and counts 2 -> adjust it rather than skip it, and say so in the PR.

### Proof
- Tests: requirements 1, 5, 6 by the api sync tests; requirement 4 by the worker sender test; requirements 2 and 3 by the existing upsert path (unchanged) and the sync test.
- Manual: "not walked in a browser": api and worker only, no UI change.

## Deviations log
