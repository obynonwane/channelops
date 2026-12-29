---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-22
---

# Spec: Make SAML single sign-on dependable

SAML sign-in is proved by an automated test against a separate identity-provider implementation, instead of a faked reply. A sign-in reply can be used once and only if ChannelOps asked for it. The signing certificates are read properly from the provider's metadata, several are accepted during a rotation, and the setup page warns when they are about to expire. The setup page also gets a "Test connection" step, and "SSO only" cannot be turned on before a test has passed. Signing out ends the ChannelOps session only.

## Requirements
1. An automated test (`saml-real-idp.test.ts`) runs a real SAML identity provider implementation inside the test process, with test keys made for the test, and no network. It proves: a correct sign-in leaves the person signed in (Better Auth accepts the cookie); a reply signed by another key is refused; a reply that was changed after signing is refused; the same reply sent twice is refused the second time; a reply the service never asked for is refused.
2. A sign-in reply is accepted only for a request ChannelOps made in the last 10 minutes, and only once. The assertion inside it is also remembered, so it cannot be replayed under a new request. Both are kept in the database, so they hold across several api processes.
3. The signing certificates are taken from the provider's metadata: every certificate marked for signing, or not marked, and none marked for encryption. All of them are saved and all of them are trusted, so a provider that publishes the old and new certificate during a rotation keeps working. Metadata with no usable certificate is refused with a plain message.
4. When a sign-in reply fails the signature check and the organisation saved a metadata address, ChannelOps fetches the metadata once, stores any new certificates and tries again. A saved metadata XML (no address) is never refreshed.
5. `GET /api/security/sso` returns, whether or not SSO is set up, the reply address and identifier ChannelOps gives the provider (`serviceProvider`), and, once set up, when the latest saved certificate expires (`certificateExpiresAt`) and when the connection was last tested (`testedAt`).
6. `POST /api/security/sso/test` (owner or admin) starts a test sign-in at the provider. The return step recognises a test, runs every check a real sign-in runs including the email domain, creates no account and no session, and records the time of the pass on the saved SSO setup. Any change to the provider settings or the email domain clears that time.
7. `PATCH /api/security/sso/sso-only` with `true` is refused, with a plain message, unless a test has passed since the last change.
8. The setup page shows the reply address and identifier with a copy control, the "Test connection" button and its result, a warning when the saved certificate expires within 30 days or has expired, and keeps the "SSO only" switch off and explained until a test has passed. The wording uses no "ACS", "NameID" or "assertion" without saying what it means in the same line.
9. Signing out of ChannelOps ends the ChannelOps session only. The setup page says so.
10. Existing behaviour stays: SSO is open to every plan, sign-in only for the verified email domain, new people start with no role and choose a Space.
11. `SAAS_PRD.md` SSO sections are updated, including the stale tier wording at "G+" (section 8, the settings table) and "Phase 4 (Enterprise)" (the security table); `SAAS_PRD.html` is regenerated.
12. Tests for each requirement; lint ceilings and the copy-paste threshold do not rise.

## Design
`getSaml(orgId, config)` in `routes/saml.ts` builds the provider client from a small service. The client is created with `validateInResponseTo: 'always'`, `rejectReplayedAssertions: true`, `requestIdExpirationPeriodMs` of 10 minutes, `idpCert` as the list of saved certificates, and a cache that lives in the database. `@node-saml/node-saml` 5.2 already supports all four; the new code is the database cache and the certificate handling. The audience check is already on (the library defaults it to our identifier).

- **Cache:** a table of key, value and expiry. `saveAsync`, `getAsync`, `removeAsync`, `consumeAsync` (delete and return in one statement) and `saveIfAbsentAsync` (insert, do nothing on conflict) are the five methods the library calls. Keys start with the organisation id. Expired rows are deleted whenever a row is saved, so no worker job is needed.
- **Login:** `GET /api/auth/saml/login/:orgId` asks the library for the redirect, which saves the request id in the cache. Test connection does the same with a value saying "test, started by this admin".
- **Return:** `POST /api/auth/saml/callback/:orgId` reads the request id from the reply, looks up its purpose, validates (which consumes the id), and then either runs today's sign-in or, for a test, records the pass and sends the admin back to the security page with a plain result word in the address (`?sso=tested` or `?sso=failed`).
- **Certificates:** a function reads every `X509Certificate` under a `KeyDescriptor` whose `use` is `signing` or missing, builds the PEM, and keeps them all in the existing `idp_certificate` column, one PEM block after another. An existing single value keeps working unchanged. The expiry date is read from the certificate when needed, not stored.
- **Refresh:** on a signature failure with a saved metadata address, the existing safe fetch (`fetchPublicHttpsText`) reads the metadata once, the certificates are replaced, and the reply is validated once more.
- **IdP-started sign-in** (the provider's own app tile) is no longer accepted: a reply must answer a request ChannelOps made. People start from ChannelOps's "Sign in with SSO".

### Data
Migration `0104_saml_cache_and_test.sql`, with a DOWN:
- `saml_cache` (`key text primary key`, `org_id uuid not null references orgs on delete cascade`, `value text not null`, `expires_at timestamptz not null`), with an index on `expires_at`. The sign-in routes are unauthenticated, so the table has no tenant policy, like `sso_configs`; every key carries the organisation id.
- `sso_configs.sso_tested_at timestamptz` (nullable, so no default is needed).

DEV-129's remaining Space-scoping migrations move to 0105 and later; its plan is updated in its next pull request.

### Interfaces
- `GET /api/security/sso`: adds `serviceProvider: { replyUrl, identifier }` always, and `certificateExpiresAt`, `testedAt` inside `config`.
- `POST /api/security/sso/test` (owner or admin; refused with a plain message when SSO is not set up or the domain is not verified): `{ url }`, the address to send the browser to.
- `PATCH /api/security/sso/sso-only`: a 400 with "Test the connection first" when `true` is sent and no test has passed since the last change.
- `GET /api/auth/saml/login/:orgId` and `POST /api/auth/saml/callback/:orgId`: behaviour as above.
- No new environment variables. The api and web release together.

## Policy check
+----------------+--------+--------------------------------------------------------------------------------------------+
| Policy         | Result | Note                                                                                       |
+================+========+============================================================================================+
| Consistent     | pass   | The PRD is updated; IdP-started sign-in was never specified.                               |
| with           |        |                                                                                            |
| SAAS_PRD.md    |        |                                                                                            |
| (or the        |        |                                                                                            |
| departure is   |        |                                                                                            |
| stated)        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Locked stack   | flag   | Two development-only packages are added for the test (an identity provider library and a   |
| and accepted   |        | test certificate maker): not runtime, not a stack change, but the owner confirms.          |
| ADRs not       |        |                                                                                            |
| contradicted,  |        |                                                                                            |
| or a new ADR   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md      | pass   | Timestamps are `timestamptz` in UTC; wording defined in requirement 8.                     |
| product rules  |        |                                                                                            |
| hold (plain    |        |                                                                                            |
| language, env  |        |                                                                                            |
| gate, UTC, one |        |                                                                                            |
| variant per    |        |                                                                                            |
| platform)      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Layering:      | pass   | The cache and the certificate reader are a service and a repository; the routes stay thin. |
| routes HTTP    |        |                                                                                            |
| only, services |        |                                                                                            |
| logic,         |        |                                                                                            |
| repositories   |        |                                                                                            |
| queries        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Migrations     | pass   | 0104 adds a table and a nullable column; the DOWN drops both.                              |
| have a working |        |                                                                                            |
| DOWN and       |        |                                                                                            |
| replay on an   |        |                                                                                            |
| empty database |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Tenant         | pass   | Keys carry the organisation id; the unauthenticated lookups are by id in the signed reply, |
| isolation: no  |        | as `sso_configs` is today.                                                                 |
| query can      |        |                                                                                            |
| return another |        |                                                                                            |
| org's rows     |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Secrets stay   | pass   | Test keys are made at test time and never saved; the test packages are dev-only and not in |
| out of code,   |        | the image.                                                                                 |
| logs, images,  |        |                                                                                            |
| telemetry; new |        |                                                                                            |
| env vars in    |        |                                                                                            |
| .env.example   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| API contract   | pass   | Same tag.                                                                                  |
| change: api    |        |                                                                                            |
| and web        |        |                                                                                            |
| released       |        |                                                                                            |
| together       |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md,     | pass   | Requirement 11; a note in the deploy docs that `BETTER_AUTH_URL` must be the https api     |
| deploy docs    |        | address.                                                                                   |
| and the PRD    |        |                                                                                            |
| updated in     |        |                                                                                            |
| this unit      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Decision made  | no     | No architectural decision: the library features already exist; IdP-started sign-in is      |
| or changed     |        | dropped by a constraint of using them, recorded in the PRD.                                |
| (write the ADR |        |                                                                                            |
| now)           |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+

## Flagged concerns
- **IdP-started sign-in stops working.** Some customers click the ChannelOps tile in their provider's app list. After this change that does nothing useful; they must start from ChannelOps. Supporting both would mean accepting replies that answer no request, which is the replay gap this unit closes. The owner confirms.
- **Two development-only packages** (see the policy table).
- **Real provider unproven until the owner tries one.** The test provider proves the protocol, not each vendor's quirks (attribute names, certificate layout). Requirement 1 does not replace the owner's manual check.

## Open questions resolved
Recommendations, waiting for the owner:
- **A real provider account:** the owner's. I will write the exact clicks once I know which one.
- **Sign-out:** ChannelOps session only (requirement 9). Single logout is later work.
- **Starting role of a new SSO person:** viewer, then they choose a Space, as today.
- **Certificate expiry:** the setup page only (requirement 8). An email to the owner is later work.
- **More than one provider or domain per organisation:** one of each, as today.

## Out of scope
- Single logout, IdP-started sign-in, more than one provider or domain per organisation.
- Mapping roles or Spaces from the provider's reply.
- An automatic certificate refresh job, and an email warning before a certificate expires.
- SCIM and Microsoft or Google OAuth sign-in.
