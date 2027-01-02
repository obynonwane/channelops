---
stage: spec
status: accepted
intent: ./intent.md
author: claude
accepted_by: Obinna Johnson
created: 2027-01-02
---

# Spec: Rich media and link previews on linked WhatsApp groups and channels

An operator attaches images, video, audio and documents to an announcement, and they go to linked WhatsApp groups, community
announcement groups and channels with the caption, file name and type kept. Each file is uploaded to WhatsApp once for a number
and reused for every target of that kind, and a web address in the text becomes a preview card that is read once. A channel
refuses Office documents with a plain reason, and a shortened link is flagged before sending. The official WhatsApp route and
sending to individuals do not change.

## Requirements

**Data and upload**
1. An announcement keeps its attachments as details: `attachments` (jsonb, default `[]`), each `{ url, name, mimeType, size, kind }`
   with `kind` one of `image`, `video`, `audio`, `voice`, `document`. `attachment_urls` stays and is always the list of those
   addresses, so every other platform works as before.
2. `POST /api/attachments/upload` accepts, with these default limits: images `image/jpeg`, `image/png`, `image/webp` up to 16 MB;
   video `video/mp4` up to 64 MB; audio `audio/mpeg`, `audio/ogg` up to 16 MB; documents PDF, DOCX, XLSX and ICS (`text/calendar`)
   up to 100 MB. The existing types (GIF, TXT) and the 25 MB limit stay for the other platforms and are not sent on a linked
   number (requirement 12). The answer includes `name`, `mimeType`, `size` and `kind`. The type is checked from the file's own
   bytes, not only the name or the type the browser sent.
3. The four limits are staff settings (`wal_media_image_mb`, `wal_media_video_mb`, `wal_media_audio_mb`, `wal_media_document_mb`),
   editable on the admin WhatsApp phone limits page with an audit entry, and read by the upload route.
4. Create and update of an announcement accept `attachments`. Every address must be inside the organisation's upload folder
   (`isOrgStorageUrl`). A request with only `attachmentUrls` still works and the details are filled in from the stored file.
5. Voice notes: an audio attachment has a "send as a voice note" choice that sets `kind` to `voice`. An MP3 sent as a voice note
   is refused with a plain reason, because WhatsApp voice notes are OGG (Opus).

**Sending**
6. The engine interface gains media: prepare a file once for a kind of target (group or channel) and send a prepared file to a
   target with an optional caption. No file outside the one engine implementation touches the WhatsApp library (ADR 0043).
7. A linked send sends the announcement text as the caption of the first image, video or document. Audio and voice notes take no
   caption, so the text is sent first as its own message. Further attachments follow as their own messages, in order. Each
   message is paced, counted against the burst window and the daily cap, and held the same way as a text message. One target
   is charged once, as today.
8. The delivery keeps one row. It is `sent` only when every part was sent. If a later part fails, the delivery is `failed` with a
   plain reason that names what went out and what did not. A retried job resumes at the part that failed and never sends a
   part twice (a Redis record of sent parts, 7 days).
9. Upload once. The first send of an attachment from a number prepares it (upload to WhatsApp) and stores the pointers under
   `wal:{orgId}:{connectionId}:media:{announcementId}:{index}:{group|channel}` for 24 hours, encrypted with `encryptSecret`
   (the media key is a secret). Every later target of the same kind from that number reuses them and does not upload.
   Groups and channels are separate kinds because WhatsApp takes a channel's media through a different, unencrypted upload.
   The send lock already serialises a number, so the first send does the upload.
10. The thumbnail: images use `sharp` (already in the worker image); video needs `ffmpeg` in the worker image, installed in the
    Dockerfile. A video whose thumbnail cannot be made is sent without one, not failed.
11. Test environment: the existing `ALLOWED_TEST_JIDS` gate applies to media sends unchanged.

**Target rules and validation**
12. A group or community announcement group takes text, image, video, audio, voice and document. A channel takes text, image,
    video and link previews only. The kinds a linked number cannot send (GIF, TXT) are refused for that target.
13. When an announcement is submitted or approved with an attachment a chosen channel cannot take, the api refuses it with
    a plain message naming the file and the channel ("Channel Partner news takes images and videos only. Remove report.docx or
    choose groups."). The composer shows the same note while the person chooses. The worker repeats the check and fails the
    delivery with the same wording, so nothing relies on the screen.
14. Attachments never go to individuals; the existing refusal stays.

**Link previews**
15. A text message with no attachment and an `https://` address gets a preview: title, description and a small picture. The
    first address in the text is used. Any http address or a non-standard port is ignored.
16. The page is fetched by the worker with a 3 second limit, at most 3 redirects, at most 512 KB of HTML read, and only the
    `Content-Type` text/html. The picture is fetched the same way (at most 1 MB) and reduced to a small JPEG with `sharp`.
17. SSRF guard: before every request and every redirect the host is resolved and the request is refused when any address is
    private, loopback, link-local, multicast, unspecified or in 100.64.0.0/10, for IPv4 and IPv6 (including IPv4-mapped IPv6).
    The connection is made to the resolved address, so the name cannot change between the check and the request. Only ports
    80 and 443 are allowed.
18. The preview is cached in Redis under `og:preview:{sha256(url)}` for 6 hours, a failed fetch for 10 minutes, so a link sent to
    many targets is fetched once. A failed or refused fetch sends the text with no preview and is never an error for the send.
19. No new package for previews: the fetch, the tag reading and the guard are written in the worker and tested.
20. Shortener check: an address whose host is `bit.ly`, `tinyurl.com`, `t.co` or `is.gd` (and `www.` forms) shows a plain warning in
    the composer and in the create and update answers (`warnings`). It does not block sending.

**Quality**
21. The composer labels are plain: "Photo", "Video", "Audio", "Voice note", "Document". A refusal says what to do next.
22. No secret, media key or file content is logged or appears in an API answer.
23. The linked-phone method stays off by default; media uses the same switches, caps and risk notice (the notice says nothing
    about files, and a short line is added that files and links are sent too).

## Design

```
composer -> api /attachments/upload (R2) -> announcement.attachments
dispatcher -> wal-send job -> whatsapp-linked process
   processLinkedSend: for each part (text or attachment, in order)
      media pointers in Redis? -- no --> engine.prepareMedia (upload once) -> store encrypted, 24 h
                              -- yes --> reuse
      engine.sendPrepared(jid, prepared, caption)   <- paced, capped, held as a text send
   text only: preview in Redis? -- no --> guarded fetch -> store 6 h ;  engine.send(text, linkPreview)
```

- **Engine interface.** `prepareMedia(connectionId, { url, name, mimeType, kind }, audience)` returns an opaque JSON object;
  `sendPrepared(connectionId, { jid, prepared, caption? })` sends it; `send` gains an optional `linkPreview`. The Baileys
  implementation uses `prepareWAMessageMedia` and relays the prepared message to each target. The fake engine records both.
  If a live check shows a kind cannot be reused, that kind falls back to letting the library upload on each send behind the
  same interface; the callers do not change.
- **Bytes.** The worker reads the file from its R2 address only when it prepares it. Size and type are checked again against the
  stored details before the upload.
- **Caps.** Each part is a message for `recordSend`, the burst window and the daily counter.
- **Files.** New: `worker/src/lib/whatsapp-linked/media.ts` (parts, pointer cache), `link-preview.ts` (fetch, guard, cache),
  `api/src/lib/attachment-kinds.ts` (types, limits, byte check), `api/src/lib/link-warnings.ts` (shortener list). Changed:
  `routes/attachments.ts`, the announcement service and repository, `processors/whatsapp-linked-send.ts`,
  `lib/whatsapp-linked/engine.ts`, `baileys-engine.ts`, `fake-engine.ts`, the worker `Dockerfile`, the composer.

### Data
- Migration `NNNN_announcement_attachment_details.sql`: UP adds `announcements.attachments jsonb NOT NULL DEFAULT '[]'`; DOWN
  drops it. No backfill needed: an empty list means "use `attachment_urls`", and the details are filled in when an old
  announcement is read for a linked send. No drop of `attachment_urls`.
- Staff settings are `system_settings` rows named above; no migration.
- Redis: `wal:{org}:{connection}:media:{announcement}:{index}:{group|channel}` (24 h, encrypted value),
  `wal:{org}:{connection}:parts:{announcement}:{channel}` (7 days), `og:preview:{sha256(url)}` (6 h; the URL is public page data,
  not tenant data, so it is shared across organisations on purpose).

### Interfaces
- `POST /api/attachments/upload` answer gains `{ name, mimeType, size, kind }`. Announcement create and update bodies gain
  `attachments`; answers gain `warnings: [{ code: 'shortener', message }]`. Additive, but api, worker and web ship together.
- Environment: none new. Media limits are staff settings. `worker/.env.example` unchanged.
- Deploy (owner's step): nginx `max_body` for the api host is 25m and for the web host 10m today. A document over that is refused
  by nginx before the app sees it. Raising it to fit the document limit is an Ansible change.
- Worker image: `apk add ffmpeg` in the runtime stage.

### Role and route matrix
No route changes who may do what. `POST /api/attachments/upload` keeps its current rule (an organisation member with `orgContext`,
no membership gets 404). The announcement routes keep their current role rules; a test proves that a request with `attachments`
pointing into another organisation's folder is refused (400, and nothing saved) for every role that may create announcements.

## Policy check
+----------------------------------------------------------------------------------------+-------------------+----------------------------------------------------------+
| Policy                                                                                 | Result            | Note                                                     |
+========================================================================================+===================+==========================================================+
| Consistent with SAAS_PRD.md (or the departure is stated)                               | pass              | PRD §8.7 attachments: the list of allowed types widens   |
+----------------------------------------------------------------------------------------+-------------------+----------------------------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR                          | pass              | Extends ADR 0043; R2 stays; new ADR 0044 for the cache   |
+----------------------------------------------------------------------------------------+-------------------+----------------------------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant per platform) | pass              | `env` gate and ALLOWED_TEST_JIDS unchanged               |
+----------------------------------------------------------------------------------------+-------------------+----------------------------------------------------------+
| Layering: routes HTTP only, services logic, repositories queries                       | pass              | Upload checks in a lib, queries in the repository        |
+----------------------------------------------------------------------------------------+-------------------+----------------------------------------------------------+
| Migrations have a working DOWN and replay on an empty database                         | pass              | One additive column                                      |
+----------------------------------------------------------------------------------------+-------------------+----------------------------------------------------------+
| Tenant isolation: no query can return another org's rows                               | pass              | Org-scoped Redis keys; `og:preview` holds only public data |
+----------------------------------------------------------------------------------------+-------------------+----------------------------------------------------------+
| Access: a role-by-route table names the role every changing route needs                | pass              | No role changes; cross-org address test                  |
+----------------------------------------------------------------------------------------+-------------------+----------------------------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in .env.example        | pass              | Media keys encrypted; none logged; no new variable       |
+----------------------------------------------------------------------------------------+-------------------+----------------------------------------------------------+
| API contract change: api and web released together                                     | pass              | Additive; release api, worker and web together           |
+----------------------------------------------------------------------------------------+-------------------+----------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                                | pass              | Data model line, PRD §8.7, deploy README (nginx, ffmpeg) |
+----------------------------------------------------------------------------------------+-------------------+----------------------------------------------------------+
| Decision made or changed (write the ADR now)                                           | yes               | ADR 0044, Proposed                                       |
+----------------------------------------------------------------------------------------+-------------------+----------------------------------------------------------+

## Flagged concerns

1. **Large uploads.** A 100 MB document passes through the api, which reads the whole file into memory before it writes it to R2,
   and nginx stops anything over 25 MB (api) or 10 MB (web) today. I recommend keeping the 100 MB default as you asked, moving
   the api to a streaming write to R2 in PR 1, and you raising nginx `max_body` in Ansible. Until you do, files over the nginx
   limit are refused by nginx with a generic error. Owner decision: raise nginx, or lower the default document limit to 25 MB.
2. **Reuse across channels and groups is not proven.** The Baileys source shows a channel's media goes through a separate,
   unencrypted upload, so channels and groups are cached separately. Whether a prepared pointer can be relayed to many groups
   as-is is from the library's design, not from a run against WhatsApp. PR 2 builds it behind the engine interface and the
   spare-phone test decides; the fallback is a per-send upload that still works.
3. **Bans.** Sending files and links from a linked number is normal WhatsApp use, but uploads and repeated identical media
   raise the risk a little. The pacing and caps apply per message, which is why each part counts.
4. **ffmpeg** adds about 60 MB to the worker image.

## Open questions resolved
- Media kinds and limits -> all four kinds, staff-set limits (owner accepted).
- Thumbnails -> `sharp` for images, `ffmpeg` in the image for video.
- Office document on a channel -> refused with a plain reason, no link card in this unit.
- Shortener -> warn, do not block.
- Upload cache -> Redis, 24 hours, with a key per number, attachment and target kind. This departs from the brief's key
  `wa:media:{announcement_id}:{tenant_id}`: the prefix follows the linked-number key list (`wal:`), and the number and kind are
  in the key because an upload belongs to one number and channels use a different upload.
- S3, MinIO, local storage, whatsmeow and the official route -> out of scope.

## Out of scope
- The official WhatsApp route and its media; individuals and group membership; S3, MinIO or local file storage.
- Turning a Word or Excel file into a hosted download card for channels.
- Stickers, contact cards, locations, polls, and reactions.
- Editing or deleting a sent media message.
- Reminders (they keep `attachment_urls` only).
