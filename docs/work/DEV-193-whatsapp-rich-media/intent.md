---
stage: intent
status: accepted
author: claude
accepted_by: Obinna Johnson
created: 2027-01-02
branch: feat/dev-193-whatsapp-rich-media
adr: none
implements: [0043]
external_refs: ["928", "DEV-193", "#904", "DEV-190"]
---

# Intent: Rich media and link previews on linked WhatsApp groups and channels

## Problem

A linked-phone WhatsApp send carries text only. The composer already lets an operator attach files to an announcement, and
the official WhatsApp route sends the first one, but the linked-phone process ignores attachments completely. A link in
the text shows as a bare address, not a preview card. Operators who post to groups and channels cannot send an image, a
PDF, a video or a voice note, and a link to an article or a signup page looks plain.

## Proposed outcome

- An operator attaches images, videos, audio and documents to an announcement and they reach linked groups, community
  announcement groups and channels, with the caption and the original file name and type kept.
- A file is uploaded to WhatsApp once for an announcement and reused for every group and channel it goes to, so a
  broadcast to many targets does not upload the same file many times.
- A text message with a web address shows a preview card (title, description, picture). The page is read once and the
  answer is reused across targets.
- A channel accepts text, images, videos and link previews. An Office document sent to a channel is refused with a plain
  reason in the composer, or turned into a link card. Groups accept everything above.
- A link shortener (bit.ly, tinyurl.com, t.co, is.gd) is flagged before the message goes out.

## What already exists (so this unit does not redo it)

- Uploads: `POST /api/attachments/upload` stores a file in Cloudflare R2 (25 MB limit; JPEG, PNG, GIF, WebP, PDF, DOCX,
  XLSX, TXT). An announcement keeps only a list of file addresses (`announcements.attachment_urls`), with no file name,
  type or size.
- Composer: `AttachmentsField` in the new-announcement page.
- Worker: the Docker image already ships `sharp`. There is no `ffmpeg`. The linked-phone engine (`LinkedWhatsAppEngine`)
  has `send(text, replyTo)` only.
- Not present: link previews, a shortener check, video, audio, ICS, a media cache.

## Affected users and systems

- Users: operators and org admins who post to linked groups and channels; the owner who runs the deploy.
- Systems: api (`routes/attachments.ts`, announcement routes, `lib/object-storage.ts`), worker (the `whatsapp-linked`
  process, `LinkedWhatsAppEngine`, `processors/whatsapp-linked-send.ts`, the image and `Dockerfile`), web (composer,
  `AttachmentsField`), a migration for attachment details, Redis keys, `api/.env.example` and `worker/.env.example`.
- Governing ADRs: 0043 (linked-phone process and limits), 0017 (repositories own queries and tenant scope).
  Storage is Cloudflare R2 (locked stack), not S3 or MinIO.

## Constraints

- The linked-phone method stays off by default and keeps its pacing, caps and risk notice. Media counts against the same
  caps. Sending to an individual stays refused (DEV-190 spec requirement 5).
- The WhatsApp library is used only inside the one engine file (`LinkedWhatsAppEngine`, ADR 0043).
- Every schema change is a migration with a working DOWN. Every new variable is in the app's `.env.example`.
- No new service, no paid package. A page fetched for a preview must not reach private or internal addresses.
- Plain language in the UI.
- Released as api, worker and web together.

## Open questions

All accepted as suggested by the owner on 2027-01-02.

- [x] Media kinds on the linked route. The brief lists images (16 MB), documents (100 MB, configurable), video (64 MB MP4)
  and audio or voice notes. I suggest all of them, with the limits configurable by staff in the admin app as other
  WhatsApp limits are. Owner: owner.
- [x] Thumbnails. Images can use `sharp` that is already in the image. Video thumbnails need `ffmpeg` in the worker
  image. I suggest adding it, because a video without a thumbnail looks broken. Owner: owner.
- [x] A document sent to a channel. I suggest refusing it in the composer with a plain reason, and not turning it into a
  link card in this unit. Owner: owner.
- [x] Shortener links. I suggest a warning the operator can override, not a hard block, because a short link is not
  always spam. Owner: owner.
- [x] Where the upload cache lives. The brief keeps WhatsApp's upload pointers in Redis for 24 hours under
  `wal:media:{announcement_id}:{org_id}`. I suggest the same, with the key in the linked-phone key list. Owner: owner.
- [x] The brief mentions S3, MinIO or local storage and the official route's media. I suggest both are out of scope:
  storage stays R2, and the official route keeps today's behaviour. Owner: owner.

## Acceptance

- An announcement with an image, a PDF and a video reaches a test group and a test channel on a spare linked number, and
  the same file is uploaded to WhatsApp once.
- A link in the text shows a preview card, and a second target reuses the same preview without fetching the page again.
- A Word file on a channel is refused with a plain reason; a shortener link shows a warning.
