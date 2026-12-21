# Verification: Audiences

- api suite 3115 tests, also with `TENANT_RLS=on`, worker 534 tests, web 260 tests, on throwaway local Postgres; CI green on every PR (see each PR's checks).
- Migrations 0099, 0100, 0101 applied up, down, up on local Postgres.
- Browser (local stack, light mode): add-channel flows (#424); Send to with Audiences, Validators-only send gave 2 delivery rows matching the confirm sentence; the reminder page from that announcement offered only those 2 channels (#433).
- Not verified: Specific channels and "One from each audience" in a browser, scheduled send end to end, phone layout, Discord sync modal, a live worker delivering. The owner checks these on the live app after the release.
