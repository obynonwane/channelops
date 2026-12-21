# 0028. What belongs to a Space is decided by its own Space or by its channel's Spaces, checked in the api

- Status: Proposed
- Date: 2026-12-21
- Issue: #445

## Context
A Space keeps one team's work apart from another's. Announcements, reminders, campaigns, partners and segments carry a `space_id`, and a channel reaches a Space through `channel_space_assignments` (many to many). Conversations, analytics, audiences, announcement templates, outbound webhooks, endpoint monitors and the email sender are scoped to the organisation only. The database enforces only the organisation (row-level security on `org_id`); every Space check today is application code, and the api has no ambient "current Space": the web sends `spaceId`. ADR 0017 requires `orgId` on every tenant query.

## Decision
1. Things with their own life (audiences, announcement templates, outbound webhooks, endpoint monitors) get a `space_id` column.
2. Things that follow a channel (conversations, the numbers in analytics, SLA breaches) take their Space from the channel's assignments and get no column. A message on a channel in two Spaces shows in both. A message on a channel in no Space is visible to org owners and admins only.
3. The email sender domain stays an organisation asset (verified once); each Space chooses which domain it sends from, as `spaces.email_domain_id` already allows.
4. One api helper decides whether the signed-in person may read or change a Space's rows: members of the Space (by role), and org owners and admins for every Space. A request for another Space's row answers "not found", never "forbidden". Every Space-scoped repository function takes `orgId` and the Space (or the set of Spaces the person can see) together.
5. Row-level security stays organisation-only. A Space check is added on top of it, never instead of it.
6. Existing rows are placed by an explicit rule per table (see the spec), never left without a Space, except announcement templates, where an empty Space means "shared with every Space" by the owner's choice.

## Alternatives considered
- **A `space_id` on every table, including `monitored_messages`.** Needs a backfill of the largest table and a change to every ingestion path, and the value would drift when a channel is moved between Spaces. Deriving from the channel keeps one source of truth.
- **Space-level row-level security.** The strongest guarantee, but the database does not know the person's Spaces today (only the org), the pooler is in transaction mode, and it is a larger change than this unit. Revisit later; it would not conflict with this decision.
- **A copy of each domain per Space.** Verification and DNS are per domain in the mail provider, so copies would be verified twice or lie about status.

## Consequences
Moving a channel between Spaces moves its history of replies and its numbers with it. A missed Space check leaks across Spaces, because the database will not catch it: the helper and a test per route (a member of another Space gets "not found") are the guard. Audiences, templates, webhooks and monitors can be duplicated by the migration so no team loses what it had; people delete the extras.
