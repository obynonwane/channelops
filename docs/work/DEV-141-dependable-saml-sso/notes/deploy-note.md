# Deploy note, DEV-141

- `BETTER_AUTH_URL` must be the api's public https address. The reply address and identifier shown on the setup page, and the audience the provider is told, are built from it. If it is wrong, every sign-in is refused; the page shows the value so a mistake is visible.
- Migration `0104_saml_cache_and_test.sql` (shipped in PR 1) adds `saml_cache` and `sso_configs.sso_tested_at`. It runs in the separate migrate step.
- Release PR 1 (#473), PR 2 (#481) and PR 3 together: PR 1 alone refuses replies the provider starts on its own, and the setup page that explains it is in PR 3.
- Companies that already use SSO: their saved certificate keeps working (an older single value is read as one certificate). They show "Not tested yet" until an admin runs Test connection; SSO only that is already on stays on until their settings are next changed, which turns it off until a test passes.
- The api now reads a company's saved metadata address when a sign-in fails its signature check (at most once a minute per company).
