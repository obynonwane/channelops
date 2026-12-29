---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-20
---

# Spec: Channels that more than one company shares

Reading the code showed that part of the intent already exists: a message already carries the sending company's name (Slack posts under the company's display name and logo, Telegram starts with the company name in bold), a Slack Connect badge already shows in the picker, the "bot is not in this channel" send error already exists, and removing a Telegram channel for one customer already leaves the other's alone. What is missing is the knowledge that a channel is shared, the warnings that come with it, a fallback sender name when a company has not set a display name, and fan-out of replies to every customer in a shared Telegram group. This spec covers only those.

## Requirements
1. A channel can be marked shared. A new column `channels.is_shared` (default false) holds it.
2. Slack: importing a channel in the picker stores `is_shared = true` when Slack reports it as shared with another workspace (`is_ext_shared`), and refreshes it on every import.
3. Telegram: when a customer links a group that another organisation already has in use, every in-use channel for that chat (in all organisations) is marked shared. The linking customer's page says "Another ChannelOps customer also uses this group. Messages you send show your company name." It never names the other customer.
4. The Slack picker labels such a channel "Shared with another company" (replacing "⚠ Slack Connect"). When any ticked channel is shared, the Import button area shows: "People from another company can read what you send to shared channels."
5. The Slack picker shows a one-line help: "Don't see a private or shared channel? In Slack, open the channel, go to Agents and apps and add ChannelOps, then choose channels again."
6. The Slack card and the Channels page show a "Shared" tag on shared channels.
7. A message sent to a shared channel always names the sending company: the organisation's display name, else its name. Slack uses it as the sender name (with the logo when set); Telegram uses it as the first bold line. Messages to other channels are unchanged.
8. An inbound message in a chat that more than one organisation monitors (Telegram, and Slack when two organisations connected the same workspace) is stored once for each of those organisations, not for none.
9. Removing or disconnecting a shared channel for one organisation leaves every other organisation's channel on the same chat sending and receiving. (Existing behaviour, now covered by a test.)

## Design

```
Telegram /start <code> -> handleStartCommand -> upsertChannel
   -> owner connection: other organisations with this chat id in use?
        yes: mark all in-use channels for the chat shared; session reports sharedWithOthers
Slack picker import -> syncSlackChannels(is_ext_shared) -> upsertChannel(is_shared)
worker dispatch -> channel.isShared ? senderName = displayName ?? name : unchanged
inbound message -> findMonitoredChannelsAcrossOrgs -> one per organisation -> ingestMessage for each
```

Layers follow ADR 0017. The cross-organisation lookup and the cross-organisation write of the flag use the owner connection (ADR 0025), return or set only the flag, and never expose who the other organisation is.

### Data
Migration `0097_channel_is_shared.sql`: `ALTER TABLE channels ADD COLUMN is_shared BOOLEAN NOT NULL DEFAULT false`. DOWN drops the column (additive; code that reads it ships in the same unit, so roll back the code before `migrate down`). The api and worker schema copies get `isShared`. The flag is not cleared when a customer later leaves a Telegram group; a stale "shared" tag only adds the company name to messages, which is harmless.

### Interfaces
- `GET /api/connectors/slack/connections/:id/channels`: unchanged shape (already returns `is_ext_shared`).
- `POST /connections/:id/channels`: stores `is_shared` from Slack for each imported channel.
- Telegram invite status response gains `sharedWithOthers: boolean` for the linking organisation.
- Channel list responses gain `isShared` (already included by the channel row).
- Web: picker label and warnings (requirements 4 and 5), "Shared" tag on `ConnectionChannels` and the Channels page, a notice on the Telegram invite success step.
- No new env vars. API contract changes: api, worker and web released together.

## Policy check
+------------------------------------------------------------+--------+------------------------------------------------+
| Policy                                                     | Result | Note                                           |
+============================================================+========+================================================+
| Consistent with SAAS_PRD.md (or the departure is stated)   | pass   | Connector sections get a short paragraph on    |
|                                                            |        | shared channels                                |
+------------------------------------------------------------+--------+------------------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new  | pass   |                                                |
| ADR                                                        |        |                                                |
+------------------------------------------------------------+--------+------------------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate,    | pass   | Plain wording above; no new rendering per      |
| UTC, one variant per platform)                             |        | channel                                        |
+------------------------------------------------------------+--------+------------------------------------------------+
| Layering: routes HTTP only, services logic, repositories   | pass   |                                                |
| queries                                                    |        |                                                |
+------------------------------------------------------------+--------+------------------------------------------------+
| Migrations have a working DOWN and replay on an empty      | pass   | 0097, additive                                 |
| database                                                   |        |                                                |
+------------------------------------------------------------+--------+------------------------------------------------+
| Tenant isolation: no query can return another org's rows   | pass   | Cross-organisation steps use the owner         |
|                                                            |        | connection and expose only a boolean           |
+------------------------------------------------------------+--------+------------------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env | pass   | None added                                     |
| vars in .env.example                                       |        |                                                |
+------------------------------------------------------------+--------+------------------------------------------------+
| API contract change: api and web released together         | pass   | Stated                                         |
+------------------------------------------------------------+--------+------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit    | pass   | PRD connector sections                         |
+------------------------------------------------------------+--------+------------------------------------------------+
| Decision made or changed (write the ADR now)               | no     | A flag and a fallback name                     |
+------------------------------------------------------------+--------+------------------------------------------------+

## Flagged concerns
1. **Departure from the accepted intent: no per-channel switch for the sender name.** The intent said an org admin can turn the sender name off per channel. I left it out: it needs a second column and a settings control, and hiding who a message is from in a channel another company reads is the opposite of what a shared channel needs. A company that does not want its name shown can leave the channel unshared. Please confirm this, or ask for the switch.
2. **Real checks are yours.** Slack Connect (`is_ext_shared`) and a two-customer Telegram group can only be tried on real accounts. The tests cover the logic with mocked Slack and a local database.
3. **Telegram `is_shared` is set at link time only** (see Data). An alternative is to compute it on every send, which costs a cross-organisation query per send. I recommend the flag.

## Open questions resolved
- Message attribution -> requirement 7 (no switch, see concern 1).
- Replies in a group two customers monitor -> requirement 8.
- One customer removes a shared channel -> requirement 9; the other is not told.
- Scope -> Slack and Telegram only.

## Out of scope
- Discord, Teams and the other platforms.
- A per-channel switch for the sender name.
- Clearing the shared flag when a customer leaves.
- Telling one customer that the other removed the channel.

## As built
- The sender name is always on in a shared channel (display name, else organisation name); the per-channel switch was dropped (#386).
- A Slack Connect channel with a pending invite counts as shared.
- Requirement 3: a Telegram chat added by hand is not marked shared; the manual add is refused when another organisation uses the chat, because a bare chat id proves nothing now that replies reach every organisation that has the chat. Residual risk (a hand-typed id claimed before the real owner links) is #390.
- Requirement 8: each organisation is ingested independently; a failure for one does not stop the others. Telegram's custom-bot path is unchanged (one owner). LINE and the rest are #384.
- Tenant isolation: the cross-organisation lookups use the owner connection (ADR 0025) and expose only a yes or no (shared flag), never who. No new ADR: the pattern is the one ADR 0025 already allows for inbound webhooks, which name only a chat.
