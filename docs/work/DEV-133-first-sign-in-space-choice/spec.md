---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-21
---

# Spec: Choose your Space on first sign-in

Every person sees one page, "Choose your Space", the first time they sign in, before the dashboard. They join a Space that is open, ask to join one that is by invitation, create one if their role allows, or continue in the Space they were invited to or already belong to. They cannot skip it. Requests to join are approved by Space Admins and org owners and admins, never expire, can be sent again once a day and can be withdrawn. Members, and people who are not yet members, can see each Space's people and their roles (names and roles only).

## Requirements
1. **First-sign-in page.** A person whose `space_chosen_at` is empty, or who belongs to no active Space, is sent to `/choose-space` instead of any app page. The page is outside the app chrome (no sidebar) and has no skip link. It leaves only when the person has a Space and confirms it.
2. **What the page offers.** (a) "Your Space": every Space the person already belongs to (an invited person sees the Space they were invited to first, "Invited by <name> · <role>"; a company creator sees the default Space), each with a "Continue in <name>" button; (b) "More Spaces in <organisation>": every other active Space, with name, description, member count, the names of its admins and a stack of member initials, each with a button by its kind: **Join** (open to join) or **Ask to join** (by invitation); (c) "Create a new Space", shown only when `canCreateSpace` is true.
3. **Plain wording.** The page opens with "A Space keeps one team's channels, messages and members apart from another's." Joining an open Space says: "You will join as a viewer: you can look around now, and a Space admin can give you the right to send." Nothing says "workspace", "org" or "membership".
4. **Choosing.** Continue in a Space the person belongs to, a successful Join, and a successful Create each end with `POST /api/me/space-choice` (the person must be a member of that Space), which sets `users.space_chosen_at` and returns the Space. The web then stores it as the active Space and goes to the dashboard, and the welcome tour starts there.
5. **Existing people are never interrupted.** The migration sets `space_chosen_at` to the time it runs for every user that exists, so only people created afterwards see the page.
6. **Ask to join.** `POST /api/spaces/:id/join-requests` creates a waiting request for the signed-in person and that Space, notifies the decision-makers, and answers 201. A Space that is open to join answers 409 ("This Space is open: join it directly."). A person already in the Space gets 409. A second request while one is waiting does not add a row: it re-notifies the decision-makers, but only if the last notice was more than 24 hours ago; otherwise it answers 429 with "You can send it again tomorrow." and the time it becomes possible.
7. **Withdraw.** `DELETE /api/spaces/:id/join-requests/mine` marks the person's waiting request withdrawn. Requests never expire.
8. **Decide.** Space Admins of the Space, and org owners and admins, list waiting requests for their Space (`GET /api/spaces/:id/join-requests`) and across every Space they may decide (`GET /api/spaces/join-requests`, also giving the count). `POST /api/spaces/:id/join-requests/:requestId/approve` adds the person with the chosen role (default `space_viewer`) and `.../decline` closes it. Both tell the person by email. Anyone else gets "not found".
9. **Notices.** Decision-makers are told by an email with a link to the Space's people page, and by a badge with the count on the sidebar's Spaces item and a banner on the Spaces page ("3 people are waiting to join"). There is no separate inbox. A Space with no Space Admin notifies org owners and admins only. The person who asked is told by email when the request is approved or declined.
10. **People and roles.** `GET /api/spaces/:id/people` returns `{ name, role }` for each member of the Space (no email) to any signed-in member of the organisation, whether or not they belong to the Space. The page shows it in a "People in this Space" panel with role labels (Space Admin, Operator, Drafter, Viewer). The same panel is reachable from each Space on the Spaces page.
11. **Org owners and admins.** An org owner may join any Space as Space Admin (as today). Org admins get the same ability on this page, since they can already see and change every Space. They see Join on every Space.
12. **Space controls stay visible.** The sidebar Space switcher always lists "New Space" for people who can create one, also when the company has one Space. Compose and the channel forms still show the Space choice only to people in two or more Spaces.
13. **Tour.** The welcome tour gains one step about Spaces ("Spaces keep teams apart. Add one for each team."), shown to people who can create one. The tour never starts before the choice is made.
14. **Design.** The page meets the design brief below and is checked in a browser on a computer and a phone in light mode, with screenshots in the PR. It respects reduced motion and is usable by keyboard.
15. **The default Space is open.** The Space created for a new company at sign-up is created open to join (`open_to_join = true`), so a newcomer can always join it, as a viewer, without waiting for anyone. The Space's settings page says so ("Everyone in your company can join this Space as a viewer") and an org owner or Space Admin can close it with the existing switch. Companies that already exist keep their current setting: no migration changes any existing Space.
16. **No new limits.** Joining a Space adds no seat: seats count people with a login. Nothing on this page sends a message to partners.

## Design
**Flow.** After sign-in the web app asks `/api/me`, which now also returns `spaceChosen` (false when `space_chosen_at` is empty or the person has no active Space). While it is false, every app route redirects to `/choose-space`. The guard is a guided step in the web app, not a security boundary: the api does not refuse other routes (a person with no Space has no data to reach anyway).

**Who sees what on the page.**
- An invited person already belongs to the Spaces their invite named (`invite_spaces`), with the roles the inviter chose. The invited Space is first, labelled with the inviter and role, with a "Continue" button. Other Spaces appear below.
- A company creator belongs to the default Space and sees it as "Your Space: <name>, the first Space for your team", then "Create a new Space" and any others.
- A person added to the company with no Space has no "Your Space" section; the page shows the others, and every Space offers Join or Ask to join.
- A new company's default Space is open to join, so a newcomer always has a working Join. If a company has closed its default Space and nothing else is open, every Space still offers Ask to join, so the page always has a next step (the person then waits for approval).

**Page layout (design brief).** Full-screen, calm, one column.
- Background `var(--color-bg)` (warm off-white), content centred, 880px wide at most, generous space (at least 48px between sections), the product wordmark small at the top, no sidebar.
- Heading "Choose your Space" in Fraunces (display), 36px on a computer and 28px on a phone; one muted line beneath with the plain explanation. Nothing else competes with it.
- **Your Space** is one large card: soft shadow, 16px radius, a thin brand-coloured left edge, the Space name in Fraunces, its description, a row of overlapping initials for its people with "12 people", and a single primary button "Continue in Support" (burnt orange). For an invited person a small line above the name: "Invited by Maria Silva · Operator".
- **More Spaces** is a responsive grid of quiet cards (two columns on a computer, one on a phone). Each card: name, a two-line description, "8 people · Admins: Ada, Tunde", initials stack, a text link "See who is in it", and one button at the foot by state: **Join** (outlined), **Ask to join** (outlined), **Request sent** with "Withdraw" and "Send again" links (the latter greyed with "You can send it again tomorrow" within 24 hours), or **Continue** for a Space they already belong to. A search box above the grid appears when there are more than 6 Spaces. The list is paged ten at a time with "Show more".
- **Create a new Space** is a dashed card first in the grid (only when allowed). It opens an inline form (name, optional description, "Create and continue"). Same plain tone.
- **People panel**: a sheet that slides in from the right on a computer and rises from the bottom on a phone, listing each person (initials, name) with a quiet role label, admins first. Closes with Escape or a tap outside.
- Colours and type come from `globals.css` variables and the existing brand tokens (burnt orange `#C84000` accent, Inter body, Fraunces display); no new colours. Buttons use the existing button styles. Success is a toast ("You are in Support").
- Motion: cards fade and rise 8px over 200 ms in sequence; disabled when `prefers-reduced-motion` is set. Focus rings visible, buttons reachable by keyboard, the panel traps focus.
- Light mode only, like every app screen.

### Data
Migrations come before DEV-129's, so DEV-129's planned numbers move up by two (its plan is updated in its own next PR).
- **0102 users.space_chosen_at:** `ALTER TABLE users ADD COLUMN space_chosen_at TIMESTAMPTZ DEFAULT now(); ALTER TABLE users ALTER COLUMN space_chosen_at DROP DEFAULT;` (the same shape as 0098: existing rows get the time the migration ran, later rows start empty). DOWN drops the column.
- **0103 space_join_requests:**
  `id uuid pk`, `org_id uuid not null references orgs on delete cascade`, `space_id uuid not null references spaces on delete cascade`, `user_id uuid not null references users on delete cascade`, `status text not null default 'pending'` (`pending | approved | declined | withdrawn`), `created_at timestamptz not null default now()`, `last_notified_at timestamptz not null default now()`, `decided_by uuid references users on delete set null`, `decided_at timestamptz`, `granted_role text`.
  A partial unique index on `(space_id, user_id) where status = 'pending'` allows one waiting request per person and Space. Index on `(space_id, status)`. Row-level security: `org_id = current_org_id()` like the other tables, with the grant to `channelops_app` (as in 0099). DOWN drops the policy and the table.
- No other table changes. `users.space_chosen_at` is UTC.

### Interfaces
Layering: routes handle HTTP only; a `services/space-join-requests.ts` holds the rules (24-hour limit, who may decide, role on approval, notices); a `repositories/space-join-requests.ts` holds the queries and takes `orgId` (ADR 0017); emails reuse `services/mailer.ts` with two new templates in `email-templates.ts` (`joinRequestEmail`, `joinDecisionEmail`).
- `GET /api/me` adds `spaceChosen: boolean`.
- `POST /api/me/space-choice` body `{ spaceId: uuid }`. 404 if the person is not a member of that Space.
- `GET /api/spaces/directory` (exists) adds per Space: `admins: string[]` (names), `memberCount`, `myRequest: { id, status, lastNotifiedAt } | null`.
- `GET /api/spaces/:id/people` returns `{ people: { name, role }[] }`.
- Join requests routes as in requirements 6 to 8, Zod on every body and param. Errors in plain English; no stack traces.
- Web: new page `web/src/app/choose-space/page.tsx`; `SpacePeoplePanel` component (also used on the Spaces page); join request list on the Space settings page; sidebar badge and Spaces-page banner; `/api/me` guard in the app layout; tour step in `tour-steps.ts`; `SpaceSwitcher` always shows "New Space" when allowed.
- No new environment variable, queue or dependency. API and web release together; each PR is safe to deploy alone (the web guard ships last).

## PR plan
1. **api:** migrations 0102 and 0103, join request routes, service and repository, emails, `/api/me`, `/api/me/space-choice`, `/api/spaces/:id/people`, directory fields. Tests for every route and the 24-hour limit; the failing tests first.
2. **web:** `/choose-space` page, guard, People panel, request list and badge, tour step, switcher change; browser check on a computer and a phone with screenshots; PRD §7.0.2 and §Spaces updated, `CLAUDE.md` data model lines, unit record (review, verification notes, plan done).

## Policy check
+----------------+--------+--------------------------------------------------------------------------------------------+
| Policy         | Result | Note                                                                                       |
+================+========+============================================================================================+
| Consistent     | flag   | PRD §7.0.2 says setup "does not ask about Spaces" and "the operator never learns a new     |
| with           |        | concept". This unit reverses that on purpose (owner decision, 2026-12-21); the PRD section |
| SAAS_PRD.md    |        | is rewritten in PR 2. Sidebar text in §7.0.2 ("Spaces are always visible", a strip on the  |
| (or the        |        | Dashboard) is already out of date (the strip was removed); corrected in the same edit      |
| departure is   |        |                                                                                            |
| stated)        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Locked stack   | pass   | Hono, Drizzle, Better Auth unchanged; ADR 0017 holds; ADR 0028 (a Space you cannot see is  |
| and accepted   |        | "not found") is not touched: every Space in the organisation is listed on this page by     |
| ADRs not       |        | design                                                                                     |
| contradicted,  |        |                                                                                            |
| or a new ADR   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md      | pass   | plain wording as in requirement 3; no send path changes; `last_notified_at` and            |
| product rules  |        | `decided_at` in UTC                                                                        |
| hold (plain    |        |                                                                                            |
| language, env  |        |                                                                                            |
| gate, UTC, one |        |                                                                                            |
| variant per    |        |                                                                                            |
| platform)      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Layering:      | pass   | as under Interfaces                                                                        |
| routes HTTP    |        |                                                                                            |
| only, services |        |                                                                                            |
| logic,         |        |                                                                                            |
| repositories   |        |                                                                                            |
| queries        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Migrations     | pass   | 0102 backfills existing users; both have a DOWN                                            |
| have a working |        |                                                                                            |
| DOWN and       |        |                                                                                            |
| replay on an   |        |                                                                                            |
| empty database |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Tenant         | pass   | `orgId` on every query and in the table's policy                                           |
| isolation: no  |        |                                                                                            |
| query can      |        |                                                                                            |
| return another |        |                                                                                            |
| org's rows     |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Secrets stay   | pass   | no new variable                                                                            |
| out of code,   |        |                                                                                            |
| logs, images,  |        |                                                                                            |
| telemetry; new |        |                                                                                            |
| env vars in    |        |                                                                                            |
| .env.example   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| API contract   | pass   | one tag                                                                                    |
| change: api    |        |                                                                                            |
| and web        |        |                                                                                            |
| released       |        |                                                                                            |
| together       |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md,     | pass   | PR 2                                                                                       |
| deploy docs    |        |                                                                                            |
| and the PRD    |        |                                                                                            |
| updated in     |        |                                                                                            |
| this unit      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Decision made  | no     | a product flow on top of the existing Space model; no new architecture                     |
| or changed     |        |                                                                                            |
| (write the ADR |        |                                                                                            |
| now)           |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+

## Flagged concerns
1. **PRD departure (§7.0.2).** The PRD promised a setup with no mention of Spaces. This unit does the opposite on purpose. The section is rewritten in PR 2. No action needed unless you disagree.
2. **Org admins joining any Space.** Today only the org owner may join a Space that is not open. Requirement 11 gives org admins the same on this page, as Space Admin, because they can already see and change every Space. Say if you want admins to use "Ask to join" like everyone else.
3. **The existing members route shows emails to everyone.** `GET /api/spaces/:id/members` returns names and email addresses to any person in the organisation, with no role check. The new people route is names and roles only, as you asked. I suggest a separate small fix to limit the old route to Space Admins and org admins; I would file it as an issue, not do it here.
4. **The guard is web-only.** A person can call the api directly without choosing. That is fine: it is a guided step, and a person with no Space can reach no data.
5. **One extra click for solo sign-ups.** A company creator sees the page once with one Space. Accepted by the owner.
6. **Open default Space shows its content to the whole company.** A viewer can read a Space's channels, announcements and replies. A new company's default Space starts open, so every new member can look at it. The owner can close it in one switch. Existing companies are not changed.
7. **Email volume.** One email per decision-maker for each request, at most once a day per request. Space Admins who are also org admins get one email, not two.

## Amendment (2026-12-21, after acceptance)
The owner asked that the default Space be open to join, so a new person is never left waiting. Added requirement 15. Effect: `auth.ts` creates the default Space with `openToJoin: true`; the Space settings page labels it; existing companies are untouched. Trade-off accepted: anyone in a new company can read its default Space as a viewer until an owner or Space Admin closes it. The owner accepted the amendment on 2026-12-21.

## Open questions resolved
- Joining an open Space -> viewer, said plainly on the page (requirement 3).
- "Ask to join" -> built here (requirements 6 to 9).
- Company creator -> sees the page too.
- Order with the tour -> choose first, then the tour.
- Who decides, role on approval, how admins are told -> Space Admins and org owners and admins; viewer by default; email and a badge with a banner.
- Expiry, withdraw, re-send -> never expires; withdrawable; re-send once a day.
- What a non-member sees -> all members' names and roles, no emails.
- Design -> brief above; the owner judges it in a browser before merge.

## Out of scope
- Moving a person between organisations, joining the organisation by email domain, or several organisations per person.
- A general notification inbox. The badge, banner and email cover this.
- Limiting the old members route (concern 3).
- Changing roles or seats.
