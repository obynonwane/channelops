# 0032. A test channel needs no audience; a live channel still needs at least one

- Status: Proposed
- Date: 2026-12-24
- Issue: #562

## Context
DEV-114 decided that every channel has at least one audience and that no way of adding a channel skips it (`docs/work/DEV-114-audiences/`, PRD 47.15). The rule lives in those documents and in the api (`audiencesField` has `.min(1)`, `upsertChannel` and `insertChannelIfNew` throw without one); the database does not enforce it. An audience decides who receives a real send ("Send to" audiences). A test channel (`channels.env = 'test'`) never receives a real send: the dispatcher refuses to cross `env`. So for a test channel the audience decides nothing, yet every add-channel step asks for one, and the owner must invent one that then shows in every audience picker and filter.

## Decision
1. A channel with `env = 'test'` may have no audience. A channel with `env = 'live'` must have at least one, as today.
2. Every way of adding a channel takes an `env` (`live` or `test`, default `live`). Audiences are required only when `env` is `live`.
3. Making a test channel live needs an audience. If it has none, the request must carry one; the api refuses with a plain message otherwise.
4. Making a live channel a test channel keeps its audiences.
5. Audience counts and the "channels only in this audience" check count live channels only.
6. The database does not gain a constraint: the rule stays in the api, in one place (`upsertChannel`), so the repository insert test keeps guarding it.

## Alternatives considered
- **Give a test channel a default "Test" audience.** Keeps the "at least one" rule literally true, but the audience is false data: it appears in pickers, can be chosen for a real send that then reaches nothing, and travels with the channel when it goes live.
- **A database constraint or trigger for "live implies an audience".** Cannot be written as a plain CHECK (it spans two tables), a trigger would run on every channel change, and the api is already the single writer.
- **Per-platform fixes.** Each platform would drift; the owner asked for one consistent way.

## Consequences
"Every channel has at least one audience" is replaced by "every live channel has at least one audience". Code that reads audiences already tolerates an empty list; the places that did not (a Telegram invite with no audience is treated as an old invite, the audience channel count includes test channels) change in this unit. The PRD (47.15 and the test-channel paragraph) and DEV-114's statement are superseded for test channels by this ADR. Email and SMS contact imports stay live-only (a bulk list); a contact channel can be made a test channel afterwards from the Channels page.
