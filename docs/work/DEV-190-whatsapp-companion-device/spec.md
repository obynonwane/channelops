---
stage: spec
status: accepted
intent: ./intent.md
author: claude
created: 2027-01-01
---

# Spec: Connect WhatsApp by linking a phone as a companion device

An Org Owner or Org Admin links their own WhatsApp account by scanning a QR code. The groups and channels they
administer become targets, and announcements post there through the normal send pipeline. A separate small process
holds the WhatsApp sessions (as the Discord Gateway process does, ADR 0042). Staff set every limit in the admin app
(as ADR 0041 does for email), so the sending is slow, capped, paused on trouble and off by default. The method sits
beside the official route and does not change it.

## Requirements

1. The method is off unless both switches are on: the deploy setting `WHATSAPP_LINKED_ENABLED=true` and a staff
   setting that enables it for the organisation. Off means no pairing, no target list and no send.
2. An Org Owner or Org Admin starts pairing from Settings, Integrations, WhatsApp, "Link my phone". Before the QR
   code or the pairing code is shown they must accept a risk notice. The acceptance row keeps the user, the time and
   the notice version.
3. The operator links by scanning a QR code, or by giving the phone number and entering the pairing code WhatsApp
   shows on the phone. Either stores an encrypted session for that linked number. The number is a platform connection
   whose `meta.method` is `linked`; the platform key stays `whatsapp`.
4. After linking, the web app lists the groups, community announcement groups and channels of that account. Only
   those the account owns, administers or is allowed to post in can be chosen as channels. A chosen target becomes a
   channel whose `external_id` is its WhatsApp address.
5. No route or job sends to an individual chat, or adds or removes a group member. A send to an address that is not
   a group or a channel is refused with a plain reason, and a test proves it.
6. A send to a linked channel goes through the dispatcher. The dispatcher applies the env gate, the credits, the
   disconnected check and the delivery log exactly as for any platform, then hands the message to the session
   process instead of sending it.
7. The session process sends one message at a time per linked number across every worker copy, using a Redis lock
   with a token and an expiry, released only by its owner.
8. Between two sends for the same number the process waits a random time inside the staff-set range. While sending it
   shows the "typing" state for a random 1 to 2 seconds when the staff setting for it is on (default off).
9. After the staff-set burst size in the staff-set rolling window (default 15 in 15 minutes) the next send for that
   number waits a random time inside the staff-set cool-down range (default 2 to 5 minutes). The window is a Redis
   sorted set.
10. A daily counter per number (Redis, UTC day, 48 hour expiry) caps sends at the staff-set limit. For the first
    staff-set number of days after linking the lower warm-up cap applies. A send over the cap is held, not failed.
11. A send inside the organisation's quiet hours (its stored time zone, staff default 00:00 to 06:00) is held until
    the hours end, unless the announcement was sent as urgent.
12. A held delivery keeps the status `held` with a plain reason. It is released when the reason ends (cap day
    passed, quiet hours over, breaker closed, link restored). A delivery held longer than the staff-set maximum
    (default 7 days) becomes `failed` with a plain reason.
13. The circuit breaker per number counts consecutive errors in Redis. At the staff-set threshold (default 3 in 10
    minutes), or on any rate-limit answer from WhatsApp, it opens for the staff-set time (default 45 minutes), holds
    the number's sends, and alerts the admins of the organisation and staff. When the time ends the next send is
    one test send; a success closes the breaker and a failure reopens it.
14. A network drop reconnects with exponential backoff and jitter. A linked number is always in one of these states,
    shown to the operator in the words in brackets: `linking` ("Waiting for the scan or code"), `active`
    ("Connected"), `needs_relink` ("Link again": the stored session could not be restored), `logged_out` ("Logged
    out": WhatsApp answered 401, for example after the device was unlinked on the phone) and `paused` ("Paused by
    support"). A logged-out answer deletes the session from Redis and PostgreSQL, holds the number's sends and alerts
    the admins. `needs_relink` holds and alerts the same way. A new link releases the held sends.
15. Session secrets are encrypted with the existing `encryptSecret` (AES-256-GCM) in Redis and in PostgreSQL. Redis is
    a cache, PostgreSQL is the source of truth, and a key written to one is written to the other. No session key has
    an expiry.
16. The process records the time of the last event received from the phone. When no event is seen for the staff-set
    days (default 10) a reminder goes to the organisation's admins, at most once a day.
17. A staff-set proxy address for a linked number, if present, is used for that number's connection and is stored
    encrypted. With none set the connection is direct.
18. Outside production (`NODE_ENV` or `APP_ENV` not `production`), a send is refused unless the target address is in
    `ALLOWED_TEST_JIDS`. The check sits in the session process, at the last step before the socket.
19. Message variables use the existing per-target variable syntax. The composer warns when the text holds a public
    link shortener from a fixed list.
20. Staff can, in the admin app and with an audit entry each time: switch the method on or off per organisation,
    change any default, set a per-organisation override with a reason, set or clear a number's proxy, and pause or
    unlink any linked number.
21. An operator sees their number's status and today's sends against the cap, read only, and can only lower a limit
    for their own numbers, never raise it above the staff value.
22. Secrets (session, proxy, QR payload) never appear in logs, API answers or the audit log.
23. The WhatsApp library is used only through one internal interface, `LinkedWhatsAppEngine`, with one Baileys
    implementation. No file outside that implementation imports the library, and a lint rule enforces it. The
    interface covers: start a session (QR or pairing code), report the state, list the targets with `can_post`, send
    (text, a link, an optional reply to an earlier message) and deliver incoming events.
24. Incoming events (new message, receipt, logout, state change) are turned into one shape, `LinkedEvent`, and
    added to the queue `wal-events`. A handler in the same process updates the last activity time and the state. A
    message event is not stored and not shown in this unit.
25. A correction sent as a new message to a linked channel quotes the original message when its id is known.
26. A local setup is documented and works from a clean checkout: the root `docker-compose.yml` Redis and Postgres,
    `WHATSAPP_LINKED_ENABLED=true`, `ALLOWED_TEST_JIDS`, one command to start the process, and the steps to link a
    spare number.
27. The official route is unchanged. A connection without `meta.method = 'linked'` takes today's path.

## Design

### Where things run

```
web (QR, status) -> api (pair, targets, status) -> Redis + PostgreSQL <- whatsapp-linked process (sessions, sender)
                                                          ^
worker dispatcher -- enqueue "wal-send" job -------------+
```

- **Architecture note: why embedded Baileys.** Our worker is TypeScript on Node with Redis and PostgreSQL already in
  place. Baileys runs in that process with no second runtime and no second database, and its memory per session
  is small compared with a browser (the 40 to 60 MB figure is the owner's and is not verified; the plan measures it).
  whatsmeow is Go and would add a second runtime and a bridge. Evolution API and WAHA are separate services with
  their own storage, their own secrets and their own deployment, and Evolution API is built on Baileys, so they add
  a boundary without a different engine. Any browser-based library (whatsapp-web.js) is ruled out by the intent.
  Because only the `LinkedWhatsAppEngine` implementation touches the library, moving to another engine later
  means writing one new implementation.
- **Process.** `whatsapp-linked` is a new entry point in the worker image with its own container, like `discord-gateway`
  (ADR 0042). It holds one session per linked number that is active and switched on, and runs the BullMQ worker for a
  queue named `wal-send`. It needs a new ADR (see Policy check).
- **One session per number across copies.** The process takes a Redis lease `wal:{orgId}:{connectionId}:session`
  (token, renewed while held) before it opens a socket. A second copy cannot open the same session.
- **Dispatcher.** For a channel whose connection is linked, the dispatcher checks the env gate, the switch, the
  disconnected state and the credits. Then it adds a `wal-send` job with the delivery id and leaves the delivery
  `pending`. `completeIfDone` already waits while any delivery is `pending` or `held`, so an announcement completes
  when the queued sends finish.
- **Sender.** The `wal-send` job: checks `ALLOWED_TEST_JIDS`, takes the send lock, checks the breaker, the quiet
  hours, the burst window and the daily cap, shows "typing" if on, sends, writes the delivery (`sent` or `failed`),
  records the send in the window and the counter, waits the random pause, then releases the lock. Any check that
  fails re-queues the job with a delay and sets the delivery to `held` with the reason.
- **Library, free and open source ($0).** The official `@whiskeysockets/baileys` package, pinned to one exact version
  (7.4.0 was current in the npm registry when this was written; the plan re-checks on the day). It is installed only
  in the worker image and is the only new runtime dependency. Licences read from the npm registry:

  +---------------------------+---------------+---------------------------------------------------------------+
  | Package                   | Licence       | Use                                                           |
  +===========================+===============+===============================================================+
  | @whiskeysockets/baileys   | MIT           | The WhatsApp engine                                           |
  +---------------------------+---------------+---------------------------------------------------------------+
  | libsignal, baileys-core,  | MIT           | Encryption and protocol parts of Baileys                      |
  | protococktail             |               |                                                               |
  +---------------------------+---------------+---------------------------------------------------------------+
  | ws, pino,                 | MIT           | WebSocket, logging, cache                                     |
  | @cacheable/node-cache     |               |                                                               |
  +---------------------------+---------------+---------------------------------------------------------------+
  | long                      | Apache-2.0    | 64-bit numbers                                                |
  +---------------------------+---------------+---------------------------------------------------------------+
  | @hapi/boom                | BSD-3-Clause  | Error objects                                                 |
  +---------------------------+---------------+---------------------------------------------------------------+
  | lru-cache                 | BlueOak-1.0.0 | Cache                                                         |
  +---------------------------+---------------+---------------------------------------------------------------+
  | bullmq, ioredis           | MIT           | Already in use                                                |
  +---------------------------+---------------+---------------------------------------------------------------+

  Baileys' optional peers (sharp, jimp, audio-decode, better-sqlite3, link-preview-js) are not installed in this
  unit, because the method sends text and links only. They are free too (Apache-2.0 or MIT) if media thumbnails are
  added later. The plan confirms every licence again with a licence check on the lockfile, and must check the
  package name against look-alike forks. No paid edition of any package is used: BullMQ's group feature is
  avoided for that reason.
- **Redis keys** (all prefixed `wal:{orgId}:{connectionId}:`): `session` (lease), `lock:send`, `batch` (sorted set),
  `daily:{YYYY-MM-DD}`, `errors` (10 minute expiry), `circuit`, `heartbeat`, `auth:creds`, `auth:keys:{type}:{id}`. The
  constants live in one file in the worker and one in the api, as the apps share no code.

### Data

One migration, `0147_whatsapp_linked.sql`, with a working DOWN:

- `whatsapp_linked_sessions`: `connection_id` (PK, FK `platform_connections`), `org_id`, `creds_enc` text,
  `status` (`linking` | `active` | `needs_relink` | `logged_out` | `paused`), `linked_number` text, `proxy_enc` text null,
  `last_seen_at`, `linked_at`, `warmup_until`, `created_at`, `updated_at`. Index on `org_id`.
- `whatsapp_linked_keys`: `connection_id`, `type`, `key_id`, `value_enc` text, PK on all three. One row per Signal key.
- `whatsapp_linked_risk_acceptances`: `id`, `org_id`, `connection_id` null until linked, `user_id`, `notice_version`
  text, `accepted_at`. Rows are never updated or deleted by the app.
- `whatsapp_linked_targets`: `channel_id` (PK, FK `channels`), `connection_id`, `jid` text, `kind` (`group` |
  `community_announcement` | `newsletter`), `can_post` boolean, `checked_at`. A send reads `can_post` here.
- `system_settings` rows seeded by the migration (key prefix `wal_`): `wal_default_daily_cap` 50,
  `wal_warmup_days` 7, `wal_warmup_daily_cap` 20, `wal_burst_size` 15, `wal_burst_window_minutes` 15,
  `wal_cooldown_min_seconds` 120, `wal_cooldown_max_seconds` 300, `wal_pause_min_seconds` 3,
  `wal_pause_max_seconds` 10, `wal_typing_enabled` false, `wal_quiet_start` 00:00, `wal_quiet_end` 06:00,
  `wal_breaker_errors` 3, `wal_breaker_window_minutes` 10, `wal_breaker_open_minutes` 45,
  `wal_inactivity_days` 10, `wal_held_max_days` 7. Per-organisation rows use the prefix `wal_org_{orgId}_`, and the
  on or off switch is `wal_enabled_org_{orgId}`. All defaults are the owner's starting proposals and none is verified
  against WhatsApp.
- All times are stored in UTC. The quiet hours are read in the organisation's time zone at send time.
- `env` handling: a linked channel has `env` like any channel; a test channel skips the caps but still passes
  `ALLOWED_TEST_JIDS` outside production.

### Interfaces

- **Engine interface** (worker, `src/lib/whatsapp-linked/engine.ts`):

  ```ts
  type LinkState = 'linking' | 'active' | 'needs_relink' | 'logged_out' | 'paused';
  type LinkedEvent =
    | { type: 'state'; connectionId: string; state: LinkState }
    | { type: 'message'; connectionId: string; jid: string; messageId: string; at: string }
    | { type: 'receipt'; connectionId: string; jid: string; messageId: string; at: string }
    | { type: 'logout'; connectionId: string; at: string };
  interface LinkedWhatsAppEngine {
    start(opts: { connectionId: string; method: 'qr' | 'code'; phoneNumber?: string }): Promise<void>;
    stop(connectionId: string): Promise<void>;
    state(connectionId: string): LinkState;
    listTargets(connectionId: string): Promise<Array<{ jid: string; kind: TargetKind; name: string; canPost: boolean }>>;
    send(connectionId: string, msg: { jid: string; text: string; replyToMessageId?: string }): Promise<{ messageId: string }>;
    onEvent(handler: (event: LinkedEvent) => void): void;
  }
  ```

  The QR payload and the pairing code are put in Redis with a 60 second expiry by the engine and read by the api.
  Tests use a fake engine that implements this interface, so no test talks to WhatsApp.
- api, under `/api/connectors/whatsapp-linked`, behind `requireConnectorAdmin` unless noted:
  - `POST /risk-acceptance` body `{ noticeVersion }` returns `{ acceptanceId }`.
  - `POST /pair` body `{ acceptanceId, method: 'qr' | 'code', phoneNumber? }` returns `{ connectionId }`; needs a
    prior acceptance by this user, and `phoneNumber` (international format) when the method is `code`.
  - `GET /pair/:connectionId` (any Org Admin of the org) returns `{ status, qr?, code? }`. The QR payload and the
    code are read from Redis with a 60 second expiry, never stored in PostgreSQL.
  - `GET /:connectionId/targets` returns the account's groups and channels with `canPost`.
  - `POST /:connectionId/targets` body `{ jids: string[], spaceId, audiences }` creates channels for targets with
    `canPost`; others are refused.
  - `GET /:connectionId/status` (any member who can see the channels, read only) returns status, today's sends, the
    cap, the breaker state and the last seen time.
  - `DELETE /:connectionId` unlinks, deletes the session and keys, and stops the socket.
- admin app (staff roles as the admin app defines them; the plan names them exactly): a "WhatsApp link" page listing
  linked numbers with status, sends today, breaker state and last activity; buttons to pause, unlink, set or clear
  the proxy; a settings page with every `wal_` default and the per-organisation overrides; every save writes the
  audit log, as the email limit settings do.
- web: a method choice in the WhatsApp card ("Official WhatsApp Business" and "Link my phone"), the risk notice, the
  QR screen with the steps ("Open WhatsApp on your phone, tap Linked devices, tap Link a device, scan this code"),
  the target picker, and a status card with a "Link again" button. The risk notice says, in ordinary words, that
  WhatsApp's rules do not allow this, that the number can be banned, and that a dedicated number is safest. The
  plan fixes the final wording.
- env: api and worker `.env.example` gain `WHATSAPP_LINKED_ENABLED`, `ALLOWED_TEST_JIDS`; `deploy/` gains the
  process and its container limits.

### Role and route matrix

| Route | Needs | No membership | Viewer | Drafter | Operator | Space Admin | Org Admin |
| --- | --- | --- | --- | --- | --- | --- | --- |
| POST /risk-acceptance | Org Admin | 404 | refused | refused | refused | refused | allowed |
| POST /pair | Org Admin | 404 | refused | refused | refused | refused | allowed |
| GET /pair/:connectionId | Org Admin | 404 | refused | refused | refused | refused | allowed |
| GET /:connectionId/targets | Org Admin | 404 | refused | refused | refused | refused | allowed |
| POST /:connectionId/targets | Org Admin | 404 | refused | refused | refused | refused | allowed |
| GET /:connectionId/status | any member | 404 | allowed | allowed | allowed | allowed | allowed |
| DELETE /:connectionId | Org Admin | 404 | refused | refused | refused | refused | allowed |

The connect and disconnect rows follow `requireConnectorAdmin`, which allows Org Owners and Org Admins only. The
matrix becomes a test that calls each route as each role before the first PR. A connection in another organisation
answers 404. Admin-app routes are staff routes and are covered by the admin app's existing role rules, listed in
the plan.

### Tests

All tests use the fake engine and a real Redis (the repository's `docker-compose.yml`), and never call WhatsApp.
They cover: each state change and what it does to held sends; the target list keeping only what the account may
post in; a send to an individual chat or a non-group address refused; a send refused outside production when the
address is not in `ALLOWED_TEST_JIDS`; an incoming event turned into `LinkedEvent` and the activity time updated;
two workers contending for one number's lock; the burst cool-down; the daily cap and warm-up; the breaker opening,
half-opening and closing; a logout followed by a new link releasing the held sends; and the role matrix.

### Local setup

A guide, `deploy/whatsapp-linked-local.md`, gives the steps: start Redis and Postgres from `docker-compose.yml`, set
the two environment variables and the encryption key in `worker/.env`, run `npm run dev:whatsapp-linked` in `worker/` (a script this unit adds; the Discord Gateway has none and is started as `node dist/discord-gateway.js` in its container, and the new process gets the same kind of container entry),
open the web app, link a spare number by QR or pairing code, and send to a test group listed in `ALLOWED_TEST_JIDS`.
Without the variable, the process starts and refuses every send outside production.

## Policy check

+----------------+--------+--------------------------------------------------------------------------------------------+
| Policy         | Result | Note                                                                                       |
+================+========+============================================================================================+
| Consistent     | flag   | §5.5 says ChannelOps offers only the official route and a Meta partner model. This unit    |
| with           |        | adds a method the PRD does not describe, so §5.5 gets a new subsection. §5.5.5 (groups     |
| SAAS_PRD.md    |        | only see mentions) does not apply to this method.                                          |
| (or the        |        |                                                                                            |
| departure is   |        |                                                                                            |
| stated)        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Locked stack   | flag   | A new runtime dependency and a new process need a new ADR.                                 |
| and accepted   |        |                                                                                            |
| ADRs not       |        |                                                                                            |
| contradicted,  |        |                                                                                            |
| or a new ADR   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md      | pass   | Platform key stays `whatsapp`, so one variant. The env gate is kept and the test           |
| product rules  |        | allow-list is added.                                                                       |
| hold (plain    |        |                                                                                            |
| language, env  |        |                                                                                            |
| gate, UTC, one |        |                                                                                            |
| variant per    |        |                                                                                            |
| platform)      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Layering:      | pass   | Redis access sits in services of each app.                                                 |
| routes HTTP    |        |                                                                                            |
| only, services |        |                                                                                            |
| logic,         |        |                                                                                            |
| repositories   |        |                                                                                            |
| queries        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Migrations     | pass   | 0147 adds tables and seed rows; the DOWN drops them.                                       |
| have a working |        |                                                                                            |
| DOWN and       |        |                                                                                            |
| replay on an   |        |                                                                                            |
| empty database |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Tenant         | pass   | Every table and Redis key carries the organisation; repositories take it.                  |
| isolation: no  |        |                                                                                            |
| query can      |        |                                                                                            |
| return another |        |                                                                                            |
| org's rows     |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Access: a      | pass   | Table above.                                                                               |
| role-by-route  |        |                                                                                            |
| table names    |        |                                                                                            |
| the role every |        |                                                                                            |
| changing route |        |                                                                                            |
| needs          |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Secrets stay   | pass   | Session and proxy are encrypted; both new variables are listed.                            |
| out of code,   |        |                                                                                            |
| logs, images,  |        |                                                                                            |
| telemetry; new |        |                                                                                            |
| env vars in    |        |                                                                                            |
| .env.example   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| API contract   | pass   | New routes; api, worker, web and admin are released together.                              |
| change: api    |        |                                                                                            |
| and web        |        |                                                                                            |
| released       |        |                                                                                            |
| together       |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md,     | pass   | The plan lists CLAUDE.md data model, `deploy/`, and PRD §5.5 and §8.                       |
| deploy docs    |        |                                                                                            |
| and the PRD    |        |                                                                                            |
| updated in     |        |                                                                                            |
| this unit      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Decision made  | yes    | ADR "WhatsApp sessions run as their own small process, behind staff limits."               |
| or changed     |        |                                                                                            |
| (write the ADR |        |                                                                                            |
| now)           |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+

## Flagged concerns

1. **WhatsApp's terms.** WhatsApp's pages say unofficial clients and automated bulk sending break its rules and can
   get the number banned, and that it may take legal action against people who assist. The owner has chosen to
   build the method. Legal advice has not been confirmed. Until it is, the spec treats the method as off by
   default and enabled per organisation by staff.
2. **Platform standing.** Bans hit the customer's number, not ours. A pattern of bans could lead WhatsApp to act
   against ChannelOps' own business accounts, including the official route. The owner should weigh this.
3. **Library risk.** The library is unofficial and can break without notice. A breakage stops every linked number
   at once. Staff need the switch and a plain message in the UI. Many npm packages are look-alike forks with
   different licences; the plan pins the exact official package.
4. **Quiet hours for an organisation with no time zone.** Where the organisation has no stored zone, the spec uses
   UTC and shows a note asking the operator to set it.
5. **Verification gap.** The default limits, the 10 and 14 day inactivity figures, and the effect of the "typing"
   state on bans cannot be verified from here. They are starting values, changeable by staff without a release.
6. **Held versus skipped.** Issue #892 skips a send for a disconnected channel. This method holds it, as the
   owner's brief asked, so the two rules differ by platform. Both are plain in the delivery log.

## Open questions resolved

Each answer below is the assistant's proposal. The owner confirms or changes it at this gate.

- Legal advice -> not resolved (Flagged concern 1). Owner.
- Hosted and self-run, or self-run only -> both, behind the two switches, off by default; staff enable per
  organisation.
- Which library -> `@whiskeysockets/baileys`, exact version pinned, MIT and free with every dependency free (table in Design).
- Starting values -> as seeded in the migration above.
- Typing state and proxy -> both included, both staff-controlled; typing default off, proxy unset.
- Staff roles and a second person -> `super_admin` changes limits and the switch; the support role may view, pause
  and unlink; one audited change, no second approver.
- Group replies in Conversations -> not in this unit. Incoming message events only update the last activity time.
- Pairing code in the first version -> yes, because the library supports it and it is needed when a QR code cannot be
  scanned.
- Reply to an earlier message -> supported by the interface, used for a correction sent as a new message.
- Held or skipped -> held, for up to 7 days, then failed.
- Credits per send -> the same as the official route's WhatsApp credit price, until the owner sets another.
- How many numbers per process -> one process, one container limit of 256 MB per 10 numbers as a first guess; the
  plan measures it.
- Per-number queue limit -> a Redis lock per number, because BullMQ's group feature may be a paid edition only. The
  plan confirms.

## Out of scope

- Storing or showing messages that arrive from groups, and acknowledgements and monitoring for linked channels.
- Editing or deleting a sent message on WhatsApp.
- Direct messages, and adding or removing group members, in any form.
- Broadcast lists, status posts, and media beyond text and the existing attachment link behaviour.
- The provider model and the official route's fixes (DEV-189).
- A self-service proxy for operators.
