# 0044. Linked WhatsApp media is uploaded once per number and kind and its pointers are cached, and link previews are fetched by our own guarded code

- Status: Accepted
- Date: 2027-01-02
- Issue: #928

## Context
ADR 0043 lets an organisation post text to WhatsApp groups and channels from a linked phone. Announcements can carry files and
links, and a broadcast to many groups would upload the same file to WhatsApp once per group, which is slow and looks like
automation. WhatsApp also shows a preview card for a link only if the sender supplies one. Fetching a page for a preview is a
request to an address a customer typed, so it can be pointed at internal addresses.

## Decision
- The linked-phone process prepares a file (uploads it to WhatsApp) the first time a number sends it and keeps the resulting
  pointers in Redis for 24 hours, encrypted with `encryptSecret`, under a key of organisation, connection, announcement,
  attachment index and kind (group or channel). Later targets of that kind from the number reuse them. Groups and channels
  are separate kinds because a channel takes its media through a different, unencrypted upload.
- The engine interface gains `prepareMedia` and `sendPrepared`. Only the engine implementation touches the library.
- Link previews are fetched by worker code, not a package: 3 second limit, at most 3 redirects, size limits, ports 80 and 443,
  and every resolved address is checked against private, loopback, link-local and similar ranges, with the connection made to
  the checked address. The result is cached for 6 hours under a key of the hash of the address.
- `ffmpeg` is installed in the worker image for video thumbnails.

## Consequences
- A broadcast of one file to many groups uploads once per number and kind.
- The worker image grows by about 60 MB.
- A preview fetch that is refused or fails sends the text with no preview.
- A pointer that WhatsApp no longer accepts makes the send fall back to one upload for that target and refreshes the cache.
- Someone must keep the address guard correct as address ranges change; it has its own tests.

## Alternatives considered
- **Upload per target:** rejected: slow, and many identical uploads are a ban signal.
- **Cache the file bytes in Redis:** rejected: large values in Redis for no gain over the pointers.
- **`link-preview-js`:** rejected for now: we still need our own address guard and size limits around it, so it adds a
  package without removing the work.
- **Convert documents to link cards for channels:** deferred, not needed to ship.
