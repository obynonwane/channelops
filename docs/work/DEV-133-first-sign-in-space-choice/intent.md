---
stage: intent
status: draft
author: Obinna Johnson
created: 2026-12-21
branch: feat/dev-133-first-sign-in-space-choice
adr: none
implements: []
external_refs: ["#453", "SAAS_PRD.md Spaces sections"]
---

# Intent: Choose your Space on first sign-in

## Problem
A new person is put straight into the default Space. Nothing tells them what a Space is, that they can create their own, or that their team may already have one to join. The Space controls (switcher, "Switch Space" link, the Analytics Space choice) are hidden while the company has one Space, so someone who signs up alone never meets the idea. The welcome tour does not mention Spaces. People who need a different Space, or one their team already uses, do not know to look for the Spaces page.

## Proposed outcome
- On a person's first sign-in a "Choose your Space" page comes before the dashboard. It explains in one line what a Space is ("A Space keeps one team's channels, messages and members apart from another's") and offers:
  - **Join** a Space the company has opened to join, shown as a searchable list with each Space's name, description and member count;
  - **Use** the Space they were invited to (shown first, "Invited by <name>") or, when they were not invited to one, the default Space, listed like any other and not preselected;
  - **Create** a new Space, shown only to people whose role may create one.
- The person must choose one. There is no "decide later" link. They do not get into the app until they belong to a Space.
- The choice is made once. A marker on the person's account (not on the browser) records it, so a second device or browser does not ask again.
- Everyone who signs in today is marked as having chosen, so nobody is interrupted when this ships.
- When the person cannot join any Space (none is open) and cannot create one, the page says "Ask your admin to add you to a Space" and names the people who can.
- The welcome tour starts after the choice, in the chosen Space, and gains a short step about Spaces.
- The Space controls stay visible for people who can create a Space, even when the company has one Space, so a person can find "New Space" later.

## Affected users and systems
- Users: every new person (company creator, invited member, member added to the company); org owners and admins who create Spaces and decide which are open to join.
- Systems: web (new page, sign-in routing check, tour step, Space controls visibility in `SpaceContext`), api (a per-person marker read and set route; the Spaces directory and join routes already exist), database (one column on `users`, with the migration backfilling existing people as chosen, the same pattern as `tour_seen_at` in migration 0098), `SAAS_PRD.md` (Spaces and onboarding sections), `CLAUDE.md` only if a rule changes.
- Governing ADRs: 0017 (queries carry `orgId`), 0028 (a Space you cannot see answers "not found").

## Constraints
- Plain language: "Space" everywhere, no jargon, with the standard one-line meaning.
- Today a Space is either open to join (the person joins as a read-only viewer until an admin gives a sender role) or by invitation. There is no "ask to join" request. This unit does not add one (see open questions).
- Creating a Space is limited by `canCreateSpace`: org owners and admins, and operators and Space Admins of any Space. A person with no Space and no such role cannot create one.
- App screens are light-only and use the CSS variables in `globals.css`.
- A migration needs UP and DOWN, a backfill, and must replay on an empty database. The api and web release together.
- Lint warning ceilings and the copy-paste threshold are not raised.

## Open questions
- [ ] Joining an open Space makes the person a read-only viewer. Is that acceptable on a first sign-in, or should the page say so plainly ("You will be able to look around; an admin gives you the right to send")? Owner: owner. Suggested: say so plainly.
- [ ] An "ask to join" request for Spaces that are by invitation only is not in this unit. Show those as "By invitation: ask <admin>" without a button. Is that enough for now, or must a request flow ship with this? Owner: owner. Suggested: later unit.
- [ ] A company creator who signs up alone has one Space they already belong to. Should they still see the page? Suggested: yes, with the Space shown as the default and "Create a new Space" beside it, so every first-time person sees what a Space is. Owner: owner.
- [ ] Order with the welcome tour: choice first, then the tour in the chosen Space. Owner: owner.

## Acceptance
- A new person who signs up, or is invited, sees "Choose your Space" before any other page and cannot reach the dashboard until they have a Space.
- After choosing, they are in that Space, the page never appears again on any device, and the tour runs.
- A person who signed in before this shipped is never shown the page.
