---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-21
---

# Spec: Spaces are always visible

Everyone always sees which Space they are in, at the top of the sidebar, and can switch, create, browse, join and leave from there. A compact scrollable strip of Spaces, with a dashed "Create a Space" card first, tops the Dashboard and the Spaces page. Anyone who can send can create a Space. You cannot leave your only Space. Compose and Channels say which Space they act on. This reverses the rule that hid all of it until a second Space existed.

## Requirements
1. The sidebar always shows a Space switcher at the top, with the name of the active Space, for every signed-in member, including an account with one Space.
2. Opening the switcher lists the Spaces the person belongs to (the active one marked), and offers "All Spaces", "Create a Space" and "Leave this Space".
3. `GET /api/spaces` still returns `activeSpaceCount`; the web no longer hides the switcher, the "Spaces" nav item or `/spaces` on it.
4. `POST /api/spaces` is allowed for Org Owner, Org Admin, and anyone who is Space Operator or above in any Space. A Space Drafter or Space Viewer gets 403 "You need to be able to send to create a Space." The creator becomes its Space Admin (unchanged).
5. `POST /api/spaces/:id/leave` is refused with 409 "You need to be in at least one Space. Join another first." when the caller belongs to exactly one Space. Leaving any other Space still works.
6. A compact horizontal strip of Spaces shows at the top of the Dashboard and of `/spaces`, and nowhere else. The dashed "Create a Space" card is first and stays first. After it come the Spaces the person can see: a letter tile coloured from the name and the name; the active one highlighted and scrolled into view when the page opens. It scrolls sideways (touch, wheel, left and right buttons on wide screens, arrow keys), with a fade at each end that can be scrolled. Choosing a card makes that Space active. The "Create a Space" card shows only to those allowed to create (requirement 4); `/spaces?new=1` opens its form.
6a. `/spaces` also lists each Space below the strip with its description and the action that fits: Join, "By invitation", Leave, Settings (for those who manage it), and a "Member" mark. Join, Leave and Settings are not in the strip.
7. The sidebar "Spaces" item is always shown.
8. The compose page and the Channels page show "Sending in: <Space name>" (compose) and "Channels in: <Space name>" (Channels) under the page title at all times. The Space choice on compose and on adding a channel is still shown only when the person has two or more Spaces, since there is nothing to choose among one.
9. The words are "Space" in every screen. The one-line explanation is "A Space keeps one team's channels, messages and members apart from another's."
10. The tile colours use CSS variables in `globals.css`, no hardcoded colours.

## Design
`SpaceContext` keeps `showSpaces` (true when the organisation has two or more active Spaces), now used only for the Space choice on compose and on adding a channel. A new `SpaceSwitcher` component replaces the inline block in `SidebarNav`. A `SpaceTile` component draws the letter tile and is used by the switcher and the strip. A `SpaceStrip` component is the scrollable row on the Dashboard and `/spaces`. The create form and the Join/Leave actions already exist on `/spaces`; they move into the card grid. "Leave this Space" in the switcher asks first, in the menu, with the same sentence as the page and shows the API's reason when refused.

### Data
No schema change. No migration.

### Interfaces
- `POST /api/spaces`: replace `requireOrgAdmin(...)` with the sender check from `lib/space-access.ts` (`canSendInAnySpace`, plus Org Owner and Org Admin).
- `POST /api/spaces/:id/leave`: count the caller's Spaces first; 409 `{ "error": "You need to be in at least one Space. Join another first." }` when it is one.
- Web: `components/SpaceSwitcher.tsx`, `components/SpaceTile.tsx`, `components/SpaceStrip.tsx`, the Dashboard page, `app/(app)/spaces/page.tsx`, `SidebarNav.tsx`, compose and Channels pages, `globals.css` tile colours.

## Policy check
+---------------------------+--------+---------------------------------------------------------------------------------+
| Policy                    | Result | Note                                                                            |
+===========================+========+=================================================================================+
| Consistent with           | pass   | Departs from 7.0.2 (hidden until two Spaces) and 16.2 (Org Admin creates); this |
| SAAS_PRD.md (or the       |        | unit edits both in the same PR                                                  |
| departure is stated)      |        |                                                                                 |
+---------------------------+--------+---------------------------------------------------------------------------------+
| Locked stack and accepted | pass   |                                                                                 |
| ADRs not contradicted, or |        |                                                                                 |
| a new ADR                 |        |                                                                                 |
+---------------------------+--------+---------------------------------------------------------------------------------+
| CLAUDE.md product rules   | pass   | Plain language kept; the rule "Space hidden during onboarding until a second    |
| hold                      |        | team joins" is replaced in the same PR                                          |
+---------------------------+--------+---------------------------------------------------------------------------------+
| Layering                  | pass   | Counts go in a repository function, the rule in the service, routes stay HTTP   |
|                           |        | only                                                                            |
+---------------------------+--------+---------------------------------------------------------------------------------+
| Migrations                | n/a    | No schema change                                                                |
+---------------------------+--------+---------------------------------------------------------------------------------+
| Tenant isolation          | pass   | Counts and lists are by the caller's own memberships and organisation           |
+---------------------------+--------+---------------------------------------------------------------------------------+
| Secrets and env vars      | pass   | None                                                                            |
+---------------------------+--------+---------------------------------------------------------------------------------+
| API contract change:      | pass   | Create permission and leave refusal change: api and web ship in one tag         |
| released together         |        |                                                                                 |
+---------------------------+--------+---------------------------------------------------------------------------------+
| CLAUDE.md, deploy docs,   | pass   | PRD 7.0.2, 7.0.3, 16.2 and `SAAS_PRD.html`; `CLAUDE.md` rule                    |
| PRD updated               |        |                                                                                 |
+---------------------------+--------+---------------------------------------------------------------------------------+
| Decision made or changed  | no     | A product rule changes, not the architecture                                    |
| (ADR)                     |        |                                                                                 |
+---------------------------+--------+---------------------------------------------------------------------------------+

## Flagged concerns
None. One note: first value in under 3 minutes is kept because the switcher only shows a name; nothing is asked of a new account.

## Open questions resolved
- Leaving your only Space -> refused, with the sentence in requirement 5.
- Joining -> unchanged: an admin-opened Space, read-only until given a role.
- Where it shows -> sidebar switcher on every page, a strip on the Dashboard and `/spaces`, and a context line on compose and Channels. Not a strip on every page (owner agreed).

## Out of scope
- Renaming "Space" to another word.
- Inviting by Space from the switcher (stays in Settings → Team).
- Archiving or deleting a Space (stays in the Space's settings).
- A Space-level dashboard of counts on the cards.
