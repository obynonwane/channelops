# Verification

Run on 2026-12-20 against a throwaway local Postgres (never the hosted database).

- PR #394: api 230 files, 2986 tests (also `TENANT_RLS=on`); lint api 98; migration `0098_users_tour_seen_at` up, down, up.
- PR #395: web 33 files, 181 tests; lint web 212 (ceiling not raised); format clean.
- Browser check on a local stack (api and web from the branch, throwaway account): a new account sees the welcome window on the dashboard, not on the setup page; the six steps highlight the right sidebar items; arrow keys move; Done marks it seen and a reload shows nothing; "Help: take the tour" replays from step 1.
- All CI checks green on both PRs before merge.

Not verified, so #393 stays open until the owner has run these (after the next release, migration `0098` first, then api and web together):
1. Sign up a new account on the live app: the welcome window appears once, the tour runs, and it does not return.
2. The 360 px phone layout: the sidebar opens for the tour and closes after; the card fits.
3. Reduced motion and a screen reader.
4. An existing account does not see the tour unless it uses "Help: take the tour".
