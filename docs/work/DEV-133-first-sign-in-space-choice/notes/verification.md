# Verification: PR 2 (web)

- web: typecheck clean; 292 tests pass; lint 211 (ceiling 211, nothing added); format clean; jscpd 7.32%.
- api: `addedByName` tests pass (space-people, spaces).
- Browser, local stack (api 3301, web 3300, throwaway Postgres): signed in as an account with the choice marker cleared, was sent to `/choose-space`, saw the page, opened the people panel (name and role, no email), pressed "Continue in Default", landed on the dashboard.
- Screenshots: `choose-space-desktop.jpg`, `choose-space-people-panel.jpg`, `choose-space-phone.jpg` (390 px wide frame).
- Not run by hand: ask to join, approve and decline, withdraw. Covered by `choose-space-page.test.tsx`, `join-requests-list.test.tsx` and the api tests of PR 1.
