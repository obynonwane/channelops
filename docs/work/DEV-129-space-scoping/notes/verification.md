# Verification: DEV-129 Space scoping

## Automated
- api suite (local throwaway Postgres): 4041 tests after PR 6; only the four SAML/SSO files that cannot load on this machine fail. Worker: 630 pass. Lint ceilings unchanged (api 94, web 205, worker 61); jscpd api 9.
- Migration tests on seeded transactions, run alone: `audiences-per-space-migration`, `template-spaces-migration`, `webhook-spaces-migration`, `monitor-spaces-migration` (each applies the DOWN, seeds, applies the UP, checks, and rolls back).

## Browser (throwaway local stack, two Spaces, light mode)
- Audiences: a Telegram group added in the active Space lands there with that Space's audience.
- Templates: a template saved in Default is absent in Partners Team.
- Webhooks: a webhook added in Default is absent in Partners Team; the heading names the Space.
- Endpoint monitors: a monitor added in Default is absent in Partners Team; the heading names the Space.
- Email sender: as an Org Owner, the Space's sender choice offers only the verified domain (the pending one is absent); choosing it with a from prefix saved and the row read "sales@…".

## Not verified
- Two people signed in at once seeing only their own Space (covered by api tests per role).
- A real event delivered end to end to a webhook URL; the migrations on a copy of real data.
- The email domain choice in the browser as a Space Admin who is not an Org Admin (api tests only).
- `channel-placement-role.test.ts` failed in two full api runs and passed alone and on `main` CI; not touched by this unit.
