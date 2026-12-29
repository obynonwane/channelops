# AI call sites (plan step 32)

Every place api and worker call the Anthropic API, with the model tier from `lib/ai-models.ts`, who triggers it and who could pay. Found with `grep -rn "messages.create\|aiModel(" api/src worker/src`.

## api (the SDK, one key from `ANTHROPIC_API_KEY`)

+----+-----------------------------------------+-------------------+----------------------------------+----------------+
| #  | File                                    | Tier              | Triggered by                     | Payer          |
+====+=========================================+===================+==================================+================+
| 1  | `routes/ai.ts` POST                     | `review` (haiku)  | a person, in the editor          | that person    |
|    | `/announcements/:id/review`             |                   |                                  |                |
+----+-----------------------------------------+-------------------+----------------------------------+----------------+
| 2  | `routes/ai.ts` POST `/chat`             | `chat` (haiku)    | a person                         | that person    |
+----+-----------------------------------------+-------------------+----------------------------------+----------------+
| 3  | `routes/ai.ts` POST `/compose`          | `assist` (haiku)  | a person                         | that person    |
+----+-----------------------------------------+-------------------+----------------------------------+----------------+
| 4  | `routes/ask.ts` POST `/`                | `ask` (haiku)     | a person                         | that person    |
+----+-----------------------------------------+-------------------+----------------------------------+----------------+
| 5  | `routes/announcements.ts` line 316      | `moderate`        | a person sending                 | **not          |
|    | (moderation before a send, only when    | (haiku)           |                                  | charged**: it  |
|    | `CONTENT_MODERATION_ENABLED`)           |                   |                                  | is the         |
|    |                                         |                   |                                  | platform's own |
|    |                                         |                   |                                  | safety check   |
+----+-----------------------------------------+-------------------+----------------------------------+----------------+
| 6  | `routes/conversations.ts` line 177      | `replyDraft`      | a person                         | that person    |
|    | (reply draft)                           | (haiku)           |                                  |                |
+----+-----------------------------------------+-------------------+----------------------------------+----------------+
| 7  | `routes/lang-variants.ts` POST          | `translate`       | a person                         | that person    |
|    | (translate)                             | (haiku)           |                                  |                |
+----+-----------------------------------------+-------------------+----------------------------------+----------------+
| 8  | `services/formatter.ts`                 | the formatter's   | a person sending or testing      | the payer on   |
|    | `formatForPlatform(s)`, called by       | own call          |                                  | the            |
|    | `services/announcement.ts`              | (compose-like)    |                                  | announcement   |
+----+-----------------------------------------+-------------------+----------------------------------+----------------+
| 9  | `services/formatter.ts`                 | classify (haiku)  | **nothing calls it** (checked    | not charged;   |
|    | `classifyMessage`                       |                   | 2026-12-11)                      | dead code      |
+----+-----------------------------------------+-------------------+----------------------------------+----------------+
| 10 | `services/wa-classifier.ts`             | `inboundClassify` | only the old                     | not charged;   |
|    |                                         | (haiku)           | `/api/whatsapp-credits/classify` | removed with   |
|    |                                         |                   | route (checked 2026-12-11)       | the old routes |
|    |                                         |                   |                                  | in PR 12       |
+----+-----------------------------------------+-------------------+----------------------------------+----------------+
| 11 | `services/viber-classifier.ts`          | `inboundClassify` | only the old                     | not charged;   |
|    |                                         | (haiku)           | `/api/viber-credits/classify`    | removed with   |
|    |                                         |                   | route (checked 2026-12-11)       | the old routes |
|    |                                         |                   |                                  | in PR 12       |
+----+-----------------------------------------+-------------------+----------------------------------+----------------+
| 12 | `services/monitoring.ts`                | `monitor` (haiku) | an inbound partner message       | the org (no    |
|    | `ingestMessage` (line 66)               |                   | (WhatsApp, SMS, Rocket.Chat      | person);       |
|    |                                         |                   | connectors)                      | charged in PR  |
|    |                                         |                   |                                  | 11b            |
+----+-----------------------------------------+-------------------+----------------------------------+----------------+

## worker (raw `fetch` or the SDK)

+----+---------------------------------+-------------------------+--------------------+--------------------------------+
| #  | File                            | Tier                    | Triggered by       | Payer                          |
+====+=================================+=========================+====================+================================+
| 13 | `processors/autopilot-draft.ts` | `draft` (sonnet,        | a scheduled        | the org (no person); charged   |
|    |                                 | compose-like)           | autopilot job      | in PR 11b                      |
+----+---------------------------------+-------------------------+--------------------+--------------------------------+
| 14 | `processors/discord-monitor.ts` | `monitor` (haiku)       | an inbound Discord | the org (no person); charged   |
|    |                                 |                         | message            | in PR 11b                      |
+----+---------------------------------+-------------------------+--------------------+--------------------------------+

## Decisions this needs

- A call made by a person is charged to that person's AI wallet. A call with no person (rows 9 to 14) has no wallet to charge: proposal is the shared reserve of the org. An org with an empty reserve gets the plain message "your team is out of AI help" and the call is skipped (classification falls back to "noise" as it already does when the key is missing).
- The rates setting (`credit_rates`, type `ai`) is keyed by country and category; use the category for the tier (`haiku`, `sonnet`) and country `XX`.
- Rows 12 to 14 (no person) are PR 11b. Rows 1 to 4, 6, 7 and 8 are PR 11a.
- The price class comes from the tier (`aiRateClass`): the writing tiers (`compose`) are `sonnet`, all others `haiku`; staff set `credit_rates` rows for type `ai`, country `XX`, category `haiku` and `sonnet`, with `default` as the fallback.
