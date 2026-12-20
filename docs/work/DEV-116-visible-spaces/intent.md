---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-21
branch: feat/dev-116-visible-spaces
adr: none
implements: []
external_refs: ["#415", "DEV-116", "SAAS_PRD.md 7.0.2", "SAAS_PRD.md 16.2"]
---

# Intent: Spaces are always visible: see where you are, create, join, leave

## Problem
The owner cannot see Spaces. The Space picker, the "Spaces" sidebar item and the Space choice on the compose page all stay hidden until an organisation has two active Spaces (PRD 7.0.2, repeated in `CLAUDE.md`). Everything in the product lives inside a Space (channels, announcements, members, approvals), yet a person cannot tell which one they are in, cannot see the others, and has no obvious way to create, join or leave one. The pieces already exist but are behind that rule: a `/spaces` page with Create, Join and Leave, and a switcher in the sidebar.

## Proposed outcome
- The top of the sidebar always shows the Space you are in, by name, even when there is only one. Opening it lists your other Spaces and lets you switch.
- The same menu has "Create a Space", "Browse Spaces" (to join) and "Leave this Space".
- Creating one is open to anyone who can send (Space Operator and above, Org Admin, Org Owner). The creator becomes its Space Admin.
- The compose page and the Channels page say which Space they act on, so nobody sends or adds to the wrong one.
- The word stays "Space" (owner decision).
- The `/spaces` page shows Spaces as cards, one per Space: a coloured letter tile, the name, and an arrow to open it, plus a dashed "Create a Space" card (owner's sketch, as a direction, not a pixel spec).

## Affected users and systems
- Users: every member; operators and above for creating; a Space Admin for who may join.
- Systems: web (`SidebarNav`, `SpaceContext`, `/spaces`, compose and Channels pages, first-time sidebar test); api (`POST /api/spaces` permission, which today needs Org Admin; `GET /api/spaces` `activeSpaceCount`); `SAAS_PRD.md` 7.0.2, 7.0.3 and 16.2; `CLAUDE.md` rule "Space hidden during onboarding until a second team joins".
- Governing ADRs: 0017 (repository and tenant rules). No ADR is needed: this reverses a product rule, not an architectural decision.

## Constraints
- Plain language: no jargon in the explanation of what a Space is ("A Space keeps one team's channels, messages and members apart from another's").
- First value in under 3 minutes: the switcher must not add a step to onboarding; it only shows a name.
- App screens are light-only and use the CSS variables from `globals.css`.
- API and web are released together because the create permission changes.

## Open questions
- [x] Leaving your only Space: refused with "You need to be in at least one Space. Join another first." Decided by the owner ("you must be in a space"). Read as: you cannot leave your only Space.
- [x] Joining: stays as today (a Space an admin opened, joined read-only); Browse Spaces shows which are open and which need an invite. Decided by the owner.
- [x] Where it shows: the sidebar switcher, a line under the page title on compose and Channels ("Sending in: Tech Operations"), and the card page `/spaces`. Decided by the owner.

## Acceptance
- A new account sees its Space name at the top of the sidebar and can open the menu without hunting.
- From that menu a Space Operator creates a Space, switches to it, finds another to join, and leaves one.
- Compose and Channels show the Space they act in.
