---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: claude
approved_by: Obinna Johnson
created: 2027-01-02
branch: feat/dev-193-whatsapp-rich-media
---

# Plan: Rich media and link previews on linked WhatsApp groups and channels

First make attachments carry their name, type, size and kind, accept the new file types with staff-set limits, and check
them against what a group or a channel can take, with the shortener warning. Then teach the linked-phone process to send
those files once per number and reuse them, with ffmpeg in its image. Then add link preview cards, fetched safely and cached.
Last, the composer and admin screens, the risk notice line and the docs. Each step is its own pull request, and the spare-phone
test of media is done by you after the second one.

## Execution detail

### Files that change

- `api/migrations/0148_announcement_attachment_details.sql` (new): add `announcements.attachments jsonb`, with DOWN.
- `api/src/db/schema.ts` (modified): the column.
- `api/src/lib/attachment-kinds.ts` (new): allowed types, default limits, kind of a file, the check from the file's own bytes, the channel rules, plain messages.
- `api/src/lib/link-warnings.ts` (new): the shortener list and the warning.
- `api/src/routes/attachments.ts` (modified): new types and per-kind limits, streaming write to R2, answer with name, type, size and kind.
- `api/src/services/announcement.ts`, `api/src/repositories/announcements.ts`, `api/src/routes/announcements.ts` (modified): `attachments` on create and update, the organisation-folder check, the channel rule at submit and approve, `warnings` in the answers.
- `api/src/services/whatsapp-linked-settings.ts` (modified): four media limit settings (they appear on the admin WhatsApp phone limits page from these definitions).
- `worker/src/lib/whatsapp-linked/engine.ts`, `baileys-engine.ts`, `fake-engine.ts` (modified): `prepareMedia`, `sendPrepared`, `linkPreview` on send.
- `worker/src/lib/whatsapp-linked/media.ts` (new): the parts of a send, the encrypted pointer cache, the sent-parts record.
- `worker/src/lib/whatsapp-linked/link-preview.ts` (new): guarded fetch, tag reading, picture reduction, cache.
- `worker/src/lib/whatsapp-linked/keys.ts`, `settings.ts` (modified): the new Redis keys and the media limits.
- `worker/src/processors/whatsapp-linked-send.ts` (modified): send the parts in order, resume on retry, fail with a plain reason.
- `worker/Dockerfile` (modified): `apk add ffmpeg` in the runtime stage.
- `web/src/components/AttachmentsField.tsx`, `web/src/app/(app)/announcements/new/page.tsx` (modified): kinds, voice note choice, warnings, channel notes.
- `web/src/app/(app)/settings/integrations/whatsapp-linked/risk-notice.tsx` and `api/src/services/whatsapp-linked.ts` (modified): one line about files and links; new notice version.
- Tests: `api/src/__tests__/attachment-kinds.test.ts`, `attachments-upload.test.ts`, `announcement-attachments.test.ts`, `link-warnings.test.ts`; `worker/src/__tests__/whatsapp-linked-media.test.ts`, `whatsapp-linked-link-preview.test.ts`, `whatsapp-linked-send.test.ts` (modified); web composer test.
- Docs: `docs/adr/0044-*.md` and its index line (Accepted at plan approval), `SAAS_PRD.md` §8.7, `CLAUDE.md` data model line, `deploy/README.md` (nginx size, ffmpeg).

### Order of work

1. PR 1, data and upload (api). Migration and schema column; `attachment-kinds.ts` with the type and size rules and the byte check; the upload route streams to R2 and answers with the details; announcements accept `attachments`, reject another organisation's folder, and refuse a file a chosen channel cannot take; `link-warnings.ts` and `warnings` in the answers; the four limit settings. Verify: `cd api && npm run typecheck && npm run lint && npm run format:check && npm run duplicates`; the migration up, down and up again on a throwaway local Postgres; `npm test` for the new and the announcement suites against the local database; a cross-organisation address is refused in a test for each role that may create.
2. PR 2, sending media (worker). Engine `prepareMedia` and `sendPrepared` (Baileys and fake); `media.ts` pointer cache and sent-parts record; the processor sends text caption and attachments in order, counts each part, resumes at the failed part; the same channel check in the worker; `ffmpeg` in the Dockerfile; limits re-checked against the stored details. Verify: `cd worker && npm run typecheck && npm run lint && npm run format:check && npm run duplicates`; the linked test suites with `REDIS_URL` and the local database; a test that eight targets of one announcement prepare a file once; `docker build` of the worker image and `ffmpeg -version` inside it. Gate: you run the spare-phone media test (a photo, a PDF and a video to a test group and a test channel) before PR 3 merges.
3. PR 3, link previews (worker). `link-preview.ts` with the address guard, limits, cache and failure cache; the processor adds the preview to a text-only send. Verify: worker checks as above; tests for every blocked range (IPv4, IPv6, IPv4-mapped, redirect to a private address, a name that resolves to one, a port other than 80 and 443), the 3 second limit, the size caps, and one fetch for many targets.
4. PR 4, screens and docs (web, admin, docs). Composer: labelled kinds, voice note choice, live channel notes, shortener warning; the risk notice line and the new version; the admin media limits checked in the browser; ADR index, PRD, `CLAUDE.md` and deploy notes. Plan status `done`. Verify: web typecheck, lint (<=204), format, tests (all of them); admin typecheck and lint (<=8); the composer and the admin limits page checked in the browser at full size with a linked test number.

### Pull requests

Four PRs, one per step, each branched from the latest `main` (`feat/dev-193-whatsapp-rich-media-N`) after the one before merges. The docs commits on this branch (intent, spec, plan, ADR) ride in PR 1. Each PR runs `/code-review`, is recorded in a `## /code-review` comment, and merges when checks are green (ADR 0023). Release: api, worker and web together, api first; no tag without your yes.

### Risks and mitigations

- Reusing one upload for many targets may not work on WhatsApp -> the engine keeps a per-send upload fallback behind the same interface, and your spare-phone test decides before PR 3.
- A 100 MB file is blocked by nginx and buffered by the api -> the api streams to R2 in PR 1; the nginx `max_body` change is in the deploy notes for you (Ansible is yours).
- The address guard is security code -> its own test file lists every blocked range and the redirect and rebinding cases; `/code-review` is asked to look at it first.
- More messages per announcement raise the ban risk -> every part counts against the burst window and the daily cap, and a resumed job never repeats a part.
- The worker image grows by about 60 MB -> noted in ADR 0044.
- A new risk notice version asks everyone to accept again -> stated in the PR and release notes.

### Proof

- Tests: requirements 1 to 5 and 12 to 13 by the api suites; 6 to 11 by the worker media suite, including eight targets and one upload and a resumed send that repeats no part; 15 to 19 by the link preview suite; 20 by the warnings suite and the composer test; 14 and 22 by the existing refusal test and a log check.
- Manual (you, on a spare linked number): a photo with a caption, a PDF and a video to a test group and a test channel, the same file to two groups, and a message with a link; expect one upload in the worker log for the group kind, a preview card on the link, and a plain refusal for a Word file on the channel.

## Deviations log

- PR 1: the composer sends only `{url, voice?}` for each file. The api reads the name, type and size from the stored file, so a client cannot claim different details than the file has. The spec had the client send the details.
- PR 1: the api still holds an uploaded file in memory while it stores it (memory roughly equal to the file size, up to 100 MB for a document). True streaming needs a new multipart parser or uploads straight from the browser, and stays out of this unit.
- PR 1: the four file limits sit in a new "Files" group on the admin WhatsApp link settings page, so the admin page change moved from PR 4 into PR 1.
- PR 2: photo thumbnails are made with ffmpeg too. The spec said `sharp` was already in the worker image; it is not (only an optional peer of the library), and adding a native package for one small picture was not worth it. One tool makes both kinds of thumbnail, and a file whose thumbnail cannot be made is sent without one.
- PR 2: the prepared-file cache key holds a hash of the file's address, not its position, so a draft whose file is replaced within a day never sends the old upload.
- PR 2: the parts record is not used for test sends, which are meant to repeat. The media helpers live in `baileys-media.ts`, a second file allowed to import the library (lint rule updated), so `baileys-engine.ts` stays under its size limit.
- PR 2: an announcement saved before migration 0148 has files only in `attachment_urls`. The api checks those for the channel rule, but the worker sends only `attachments`, as it sent only text before. Such a draft's files go out only when it is saved again.
- PR 3: the address guard is the worker's existing `safeFetch` (connect-time address check that also stops DNS rebinding, every redirect checked, time and size limits, already covered by `ssrf-guard.test.ts`), not a second one written for previews. It gained two options: keep only the first bytes of a long page (`truncate`) and allow only ports 80 and 443 on every hop (`standardPortsOnly`). It also now fails a body over its limit even when it arrives in one piece. The new guard test lists the blocked ranges through the preview path.
- PR 3: the preview picture is reduced to a small JPEG with ffmpeg, not `sharp` (see the PR 2 deviation).
- PR 3: only the first address in a text is looked at; if it is http or on another port, the text gets no card, and a later https address is not used.
- PR 4: the shortener warning shows live in the composer from a web copy of the api check, not from the api `warnings` list, so it appears as the person types. The api check stays the one that decides.
- PR 4: the note that a chosen channel cannot take a file comes from a new `fileProblem` field on the recipients answer at the preview step, using the same rule the api applies at submit.
- PR 4: the risk notice version moved to `2027-01-03`, so everyone who accepted the notice sees the new point about files and link cards once. The file limit hints now read "The most a person can attach ... on every platform".
