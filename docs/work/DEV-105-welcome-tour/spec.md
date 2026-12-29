---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-20
---

# Spec: A welcome tour that shows a new user around the app

A new person sees a welcome window the first time they sign in, then a short guided tour that dims the page and points at six real parts of the app. It shows once per person (remembered on their account), can be skipped at any step, and can be replayed from a new Help entry in the sidebar. The tour is built by hand, with no new package.

## Requirements
1. A new column `users.tour_seen_at` (nullable). Every user who exists when the migration runs is marked as having seen the tour, so only people who sign up afterwards get it.
2. `GET /api/me` also returns `tourSeen` (true when `tour_seen_at` is set). `POST /api/me/tour` sets it to now for the signed-in person (calling it again changes nothing) and never touches anyone else's row.
3. On the first screen after sign-in, a person with `tourSeen: false` sees the welcome window: a greeting with their first name, the line "Write once. Deliver everywhere. Track every response.", the buttons "Show me around" and "Skip for now". It does not appear on the connect-a-platform setup page, and not if the browser already holds a "seen" mark.
4. "Show me around" starts the tour. Steps, in order, each shown only if the part of the screen it points at exists for that person: (1) Compose, (2) Channels, (3) Announcements (delivery and confirmations), (4) Conversations (partner replies), (5) the setup checklist, (6) Help. Each step dims the page, highlights its target, and shows a card with a title, one or two plain sentences, "Back", "Next" (the last says "Done"), "Skip tour", and "3 of 6" with progress dots.
5. Finishing, skipping, or closing (Esc, the close button, or clicking the dimmed area) marks the tour as seen: `POST /api/me/tour`, and also a browser mark if that call fails, so it never reappears in a loop.
6. A "Take the tour" button in a new Help block at the bottom of the sidebar replays the tour from the first step for any signed-in person, at any time, without changing the stored mark.
7. On a phone the sidebar is closed. The tour opens it while a step points at the sidebar and closes it when the tour ends.
8. Keyboard and screen readers: the welcome window and the tour card are dialogs (`role="dialog"`, `aria-modal`, labelled), focus moves into the card and stays inside it, Esc closes, Left and Right arrows move between steps, and the highlighted target is not made unreachable.
9. Motion: the highlight slides between steps and the card fades in. With `prefers-reduced-motion` there is no animation.
10. Look: light screens only, colours from `globals.css` variables (the burnt orange accent), the Fraunces display font for headings, and layout that stays inside the screen on a 360 px wide phone.
11. If `/api/me` fails, no tour is shown (never block the app).

## Design
`AppShell` renders `<WelcomeTour onOpenSidebar onCloseSidebar />`. The component reads `/api/me`, decides whether to open the welcome window, and listens for a window event `channelops:start-tour` that the Help button fires. Targets are found by a `data-tour` attribute on existing elements (`compose`, `channels`, `announcements`, `conversations`, `checklist`, `help`), so a missing element (a role that does not see it) simply drops that step. The spotlight is one absolutely positioned element sized to the target's rectangle with a very large box shadow as the dimming; its position and size transition for the slide. The card is placed below, above or beside the target and clamped to the viewport. Rectangles are re-read on scroll and resize.

### Data
Migration `0098_users_tour_seen_at`:
```sql
-- UP
ALTER TABLE users ADD COLUMN tour_seen_at TIMESTAMPTZ;
UPDATE users SET tour_seen_at = now();
-- DOWN
ALTER TABLE users DROP COLUMN tour_seen_at;
```
`api/src/db/schema.ts` gains `tourSeenAt`. The worker does not read it.

### Interfaces
- `GET /api/me` → `{ orgRole, tourSeen }` (extra field; older web ignores it).
- `POST /api/me/tour` → `{ ok: true }`, no body, sets `tour_seen_at = now()` where `id = :userId` and `org_id = :orgId` and it is still null. Layering: route in `routes/me.ts`, logic in `repositories/users.ts` (`getUserOrgRole` reads the flag, `markTourSeen`).
- Web: `lib/api.ts` `auth.me()` gains `tourSeen`, `auth.markTourSeen()`. New `components/WelcomeTour.tsx` (and small step data file), `data-tour` attributes in `SidebarNav.tsx`, a Help block in `SidebarNav.tsx`.
- Wording (plain): "Welcome to ChannelOps, {name}"; steps: "Compose: write your message once. We format it for every platform." / "Channels: the groups and workspaces your messages go to." / "Announcements: see where each message landed and who confirmed." / "Conversations: replies from your partners come back here." / "Your first steps: connect a channel, send a test, invite a teammate." / "Help: take this tour again whenever you like."

## Policy check
+---------------------------------------------------------------------+--------+---------------------------------------+
| Policy                                                              | Result | Note                                  |
+=====================================================================+========+=======================================+
| Consistent with SAAS_PRD.md (or the departure is stated)            | pass   | First-time experience section gets a  |
|                                                                     |        | paragraph                             |
+---------------------------------------------------------------------+--------+---------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR       | pass   | No library; Next.js, Hono, Drizzle as |
|                                                                     |        | is                                    |
+---------------------------------------------------------------------+--------+---------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one    | pass   | Plain wording above; timestamp is     |
| variant per platform)                                               |        | `timestamptz`                         |
+---------------------------------------------------------------------+--------+---------------------------------------+
| Layering: routes HTTP only, services logic, repositories queries    | pass   | Route in `routes/me.ts`, queries in   |
|                                                                     |        | the users repository                  |
+---------------------------------------------------------------------+--------+---------------------------------------+
| Migrations have a working DOWN and replay on an empty database      | pass   | 0098 up, down, up checked locally     |
+---------------------------------------------------------------------+--------+---------------------------------------+
| Tenant isolation: no query can return another org's rows            | pass   | Update keyed by the signed-in user's  |
|                                                                     |        | id and org                            |
+---------------------------------------------------------------------+--------+---------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in  | pass   | No new variable                       |
| .env.example                                                        |        |                                       |
+---------------------------------------------------------------------+--------+---------------------------------------+
| API contract change: api and web released together                  | pass   | Additive; same tag as usual,          |
|                                                                     |        | migration first                       |
+---------------------------------------------------------------------+--------+---------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit             | pass   | PRD only                              |
+---------------------------------------------------------------------+--------+---------------------------------------+
| Decision made or changed (write the ADR now)                        | no     |                                       |
+---------------------------------------------------------------------+--------+---------------------------------------+

## Flagged concerns
None.

## Open questions resolved
- Where is "seen" remembered? -> On the account (`users.tour_seen_at`), with a browser mark as the fallback if the call fails.
- Who gets it? -> Everyone who signs up after the release (existing users are backfilled as seen); steps a role cannot see are dropped; anyone can replay it.
- Hand-built or a library? -> Hand-built.

## Out of scope
- A tour for individual pages, a "What's new" popup after releases, translated tours, tour analytics (completion rate).
- Resetting the stored mark for a user from the admin app.
- A sidebar redesign; only a Help block and `data-tour` attributes are added.

## As built
- Requirement 6: replaying leaves the stored mark alone for a person who has already seen the tour; for a person who has not (for example from the setup page), finishing the replay marks it as seen, so the welcome window does not follow.
- Data: the shipped migration is `ALTER TABLE users ADD COLUMN tour_seen_at TIMESTAMPTZ DEFAULT now(); ALTER TABLE users ALTER COLUMN tour_seen_at DROP DEFAULT;` (existing users marked, no table rewrite); its DOWN drops the column.
- Interfaces: the flag is read by `getUserTourSeen`; `getUserOrgRole` is unchanged.
- Known limits: a staff member who dismisses the welcome window while impersonating a brand-new customer marks the customer's tour as seen (Help replays it); the browser fallback mark is per browser, not per person; a click on the dimmed page closes the tour, as requirement 5 says.
