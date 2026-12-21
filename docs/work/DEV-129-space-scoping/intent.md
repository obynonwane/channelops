---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-21
branch: feat/dev-129-space-scoping
adr: ../../adr/0028-space-scoping-rule.md
implements: [0017]
external_refs: ["#445", "SAAS_PRD.md §47.15 (audiences), Spaces sections"]
---

# Intent: Each Space keeps its own replies, numbers, labels, templates and integrations

## Problem
A Space is meant to keep one team's channels, messages and members apart from another's. Announcements, reminders, campaigns, partners, segments and channels already follow that rule. Seven things do not, and a person in one Space can see and change what belongs to another team:
- Conversations (partner replies) are shown to every Space.
- Analytics can show numbers for the whole organisation.
- Audiences (the labels on channels) are one list for the organisation.
- Announcement templates are one list for the organisation.
- Outbound webhooks and endpoint monitors are one set for the organisation.
- The sender email domain is chosen for the organisation, though a Space already has its own sender fields.

## Proposed outcome
Owner decided on 2026-12-21 that all seven are per Space, and that shared things stay shared only where a team would not mind:
- **Conversations:** a reply belongs to the Space of the channel it arrived on. A channel in several Spaces shows its replies in each. Someone in another Space does not see them or their count.
- **Analytics:** every analytics page shows the Space you are in. An admin can also choose "All my Spaces".
- **Audiences:** an audience belongs to one Space and only labels channels in that Space. Two Spaces can each have "Validators". Existing audiences are copied into each Space that uses them, so nothing changes on day one.
- **Announcement templates:** a template belongs to one Space. A person can share one with every Space when saving it.
- **Outbound webhooks:** a webhook belongs to one Space and fires only for that Space's announcements and replies.
- **Endpoint monitors:** a monitor, its rules and its partner mappings belong to one Space and act only on that Space's partners and channels.
- **Email sender domain:** each Space picks which of the organisation's verified domains it sends from, and its own from name and address. The domains themselves are still verified once by an org admin.
- Stays organisation-wide: platform connections (one login to Slack, Discord or Telegram, whose channels are then given to Spaces), billing, credits, seats, team and roles, branding, SSO, API keys, security, legal holds and data requests, and WhatsApp templates (Meta approves them per phone number).
- Nothing disappears on day one. Existing rows go to the Space they belong to by an explicit rule per table (stated in the spec), and anything that cannot be placed goes to a Space an org admin names, never to "no Space".

## Affected users and systems
- Users: operators and admins in every Space; org admins who manage domains and see all Spaces; partners are unaffected.
- Systems: api (conversations, analytics, audiences, announcement templates, outbound webhooks, endpoint monitors, email domains routes and their repositories), worker (reply ingestion, webhook delivery, monitor checks must carry the Space), web (Conversations, Analytics pages, Audiences pickers, Templates, Webhooks, Endpoint monitors and Email domain settings, plus the Space switcher effects), database (a `space_id` on conversations or monitored messages, audiences, announcement templates, outbound webhooks and endpoint monitors, with backfill; a per-Space domain choice), `SAAS_PRD.md` (Spaces and each affected section), `CLAUDE.md` (data model lines).
- Governing ADRs: 0017 (every tenant query carries `orgId`, now also the Space where scoped), 0027 (a send fixes its recipients; audiences must stay inside one Space), 0016 (lint and copy-paste ceilings are not raised).

## Constraints
- Plain-language UI; app screens are light-only; no hardcoded colours.
- Migrations need UP and DOWN, never edit an applied one; new NOT NULL columns have a backfill in the same migration; additive first, removals later. API and web release together.
- Row-level security keeps tenant isolation: a Space check is on top of, never instead of, the `orgId` check.
- A person who is not a member of a Space cannot read or change that Space's rows, even by calling the API directly. Org owners and admins keep seeing every Space, as they do today.
- Several PRs, one per area, each safe to deploy alone. No new dependency.

## Open questions
All five proposed answers accepted by the owner on 2026-12-21.
- [x] A channel is in two Spaces. Its audience labels: one audience per Space, so each Space labels the channel itself. Proposed; the spec confirms. Owner: Obinna Johnson
- [x] Replies that arrive on a channel with no Space (a group the bot joined by itself, "Waiting for an audience"): held for an org admin, shown to no Space, until the channel is given a Space. Proposed. Owner: Obinna Johnson
- [x] Order of the PRs. Proposed: Conversations, then Analytics (privacy first), then Audiences and templates, then webhooks and monitors, then email domains. Owner: Obinna Johnson
- [x] Is "All my Spaces" in Analytics for org admins only, or for anyone in several Spaces? Proposed: anyone, limited to Spaces they are in. Owner: Obinna Johnson
- [x] Customers on the live app today have one Space for most. Is a visible "moved to your Space" note needed on first sign-in? Proposed: no. Owner: Obinna Johnson

## Acceptance
- Signed in as a member of one Space only, I cannot see another Space's replies, analytics, audiences, templates, webhooks or endpoint monitors, in the app or by calling the API.
- An admin in two Spaces sees each Space's own, and "All my Spaces" in Analytics.
- After the migration every existing row is in a Space and nothing a team could do before is lost.
