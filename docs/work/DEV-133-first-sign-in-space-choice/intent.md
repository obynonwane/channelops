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
  - **Join** a Space the company has opened to join, shown as a searchable list with each Space's name, description, member count and who its admins are. Joining makes the person a viewer, and the page says so plainly ("You can look around now. A Space admin can give you the right to send.");
  - **Ask to join** a Space that is by invitation only. The request goes to that Space's admins and the org's owners and admins, who approve or decline it. While a request waits the person sees "Request sent to <names>" and can ask for another Space or create one;
  - **Use** the Space they were invited to (shown first, "Invited by <name>") or, when they were not invited to one, the default Space, listed like any other and not preselected;
  - **Create** a new Space, shown only to people whose role may create one.
- The person must choose one. There is no "decide later" link. They do not get into the app until they belong to a Space.
- The choice is made once. A marker on the person's account (not on the browser) records it, so a second device or browser does not ask again.
- Everyone who signs in today is marked as having chosen, so nobody is interrupted when this ships.
- Every member of a Space can see who else is in it and each person's role (Space Admin, Operator, Drafter, Viewer), so people know whom to ask for more rights. A person who is not in a Space can also see its members and their roles (names and roles, not email addresses), so they can tell whether the Space is the right one for them.
- When the person cannot join any Space and cannot create one, the page offers "Ask to join" on every Space, so nobody is left without a way forward.
- The page is designed with care: calm, spacious, clear, and in the product's own palette and type (warm off-white, burnt orange accent, Fraunces headings, Inter text). Each Space is a clean card, the explanation is one short line, and it works on a phone.
- The welcome tour starts after the choice, in the chosen Space, and gains a short step about Spaces.
- The Space controls stay visible for people who can create a Space, even when the company has one Space, so a person can find "New Space" later.

## Affected users and systems
- Users: every new person (company creator, invited member, member added to the company); org owners and admins who create Spaces and decide which are open to join.
- Systems: web (new page, sign-in routing check, tour step, Space controls visibility in `SpaceContext`, the Space members view showing roles, an inbox for join requests), api (a per-person marker route; ask-to-join, approve and decline routes; the members route and the directory return roles and admins; the Spaces directory and join routes already exist), database (one column on `users`, backfilled as chosen like `tour_seen_at` in migration 0098; a table for join requests), worker or api email and in-app notice to the admins who decide, `SAAS_PRD.md` (Spaces and onboarding sections), `CLAUDE.md` data model line for the new table.
- Governing ADRs: 0017 (queries carry `orgId`), 0028 (a Space you cannot see answers "not found").

## Constraints
- Plain language: "Space" everywhere, no jargon, with the standard one-line meaning.
- Today a Space is either open to join (the person joins as a read-only viewer until an admin gives a sender role) or by invitation. This unit adds the "ask to join" request for the second kind.
- A request is for one person and one Space at a time. Only one can be waiting; sending it again re-notifies the admins instead of adding a second.
- Creating a Space is limited by `canCreateSpace`: org owners and admins, and operators and Space Admins of any Space. A person with no Space and no such role cannot create one.
- App screens are light-only and use the CSS variables in `globals.css`. The page's design is part of acceptance, not polish for later: the owner asked for a very beautiful, clean, elegant page.
- A migration needs UP and DOWN, a backfill, and must replay on an empty database. The api and web release together.
- Lint warning ceilings and the copy-paste threshold are not raised.

## Open questions
Resolved by the owner on 2026-12-21:
- [x] Joining an open Space makes the person a viewer, and the page says so plainly.
- [x] "Ask to join" is built in this unit, for Spaces that are by invitation only.
- [x] A company creator who signs up alone also sees the page.
- [x] Choose first, then the welcome tour in the chosen Space.
- [x] Members of a Space can see the roles of the Space's members.

Also resolved by the owner on 2026-12-21:
- [x] Space Admins and org owners and admins decide a join request. An approved person gets the viewer role, and admins are told by an in-app notice and an email.
- [x] A request never expires. The person can send it again (which tells the admins again) in case it was missed, and can withdraw it.
- [x] A person who is not in a Space can see all its members and their roles.

Still to settle in the spec:
- [ ] How often a request may be sent again (suggested: once a day, so an admin is not flooded). Owner: owner, at the spec.
- [ ] Whether a non-member sees member email addresses (suggested: names and roles only). Owner: owner, at the spec.

## Acceptance
- A new person who signs up, or is invited, sees "Choose your Space" before any other page and cannot reach the dashboard until they have a Space.
- After choosing, they are in that Space, the page never appears again on any device, and the tour runs.
- A person can ask to join a Space that is by invitation only, an admin can approve or decline, and the person is told.
- A member of a Space can see each member's role.
- The owner looks at the page on a computer and a phone and judges it clean, elegant and clear.
- A person who signed in before this shipped is never shown the page.
