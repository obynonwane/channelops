---
stage: review
status: open
plan: ./plan.md
author: Obinna Johnson
created: 2026-11-30
---

# Review: Route queries move into repositories

One section per pull request, appended in order. Passes and severities come from `REVIEW.md` at the repo root. Disposition: **fix**
(addressed on this branch), **accept** (kept as is, reason given), **later** (tracked, name the issue that owns it).

## PR #133 (combined: migration round trip, home-page fix, test-DB guard, 404 fix, DEV-076 PR 1 and batch A) (2026-11-30)

Range reviewed: `origin/main..chore/combined-fixes` (`/code-review medium`).

### Important

+---+---------------------------------+----------------------------------------+---------------------------------------+
| # | Where                           | Finding                                | Disposition                           |
+===+=================================+========================================+=======================================+
| 1 | `repositories/announcements.ts` | The new doc comment said               | **fix**: comment corrected; the query |
|   |                                 | `listRecentAckTimes` returns the most  | is unchanged because this PR moves    |
|   |                                 | recent rows, but the query has no      | queries, it does not change them      |
|   |                                 | `orderBy` (as in the route it came     |                                       |
|   |                                 | from).                                 |                                       |
+---+---------------------------------+----------------------------------------+---------------------------------------+
| 2 | `web/src/app/not-found.tsx`     | A comment claimed a `<title>` was      | **fix**: `generateMetadata` now       |
|   |                                 | hoisted that no longer existed, and    | returns `Page not found — <name>`;    |
|   |                                 | the tab title lost the organisation    | checked in dev (title                 |
|   |                                 | name (a white-label regression).       | `Page not found — ChannelOps`);       |
|   |                                 |                                        | comment corrected                     |
+---+---------------------------------+----------------------------------------+---------------------------------------+
| 3 | `web/src/middleware.ts`         | One shared outage guard turned the     | **fix**: one guard per hostname, with |
|   |                                 | custom-domain lookup off for every     | the map capped at 500 entries (Host   |
|   |                                 | tenant for 30 s after a single         | headers are caller-controlled)        |
|   |                                 | failure.                               |                                       |
+---+---------------------------------+----------------------------------------+---------------------------------------+

### Nits

+---+------------------------------+-----------------------------------------------------+-----------------------------+
| # | Where                        | Finding                                             | Disposition                 |
+===+==============================+=====================================================+=============================+
| 1 | `web/src/lib/app-name.ts`    | The 1 s timeout could bake the fallback name into   | **fix**: 3 s timeout when   |
|   |                              | pages pre-rendered during `next build`.             | `NEXT_PHASE` is the         |
|   |                              |                                                     | production build, 1 s       |
|   |                              |                                                     | otherwise                   |
+---+------------------------------+-----------------------------------------------------+-----------------------------+
| 2 | ADR 0016                     | A "Later changes" section was appended to an        | **accept**: the ADR README  |
|   |                              | Accepted ADR, and it quotes 264 where the file now  | allows a Later-changes      |
|   |                              | says 239.                                           | section, and 264 is the     |
|   |                              |                                                     | value at the moment of that |
|   |                              |                                                     | change (the rule            |
|   |                              |                                                     | narrowing); 239 is after    |
|   |                              |                                                     | batch A                     |
+---+------------------------------+-----------------------------------------------------+-----------------------------+
| 3 | `routes/push.ts`             | Unsubscribe now also filters by `orgId`; the        | **later**: pre-existing     |
|   |                              | subscribe upsert does not update `orgId` or         | behaviour; changing the     |
|   |                              | `userId` on conflict, so a device re-subscribed     | upsert changes who owns a   |
|   |                              | under another org keeps its old owner.              | device, which needs a       |
|   |                              |                                                     | decision of its own         |
+---+------------------------------+-----------------------------------------------------+-----------------------------+
| 4 | `ci.yml`                     | The rollback check only looks at tables and enum    | **later**: #136 (compare    |
|   |                              | types.                                              | schema dumps)               |
+---+------------------------------+-----------------------------------------------------+-----------------------------+
| 5 | `routes/whatsapp-profile.ts` | Still imports `decryptSecret` from `db/index.js`.   | **accept**: crypto helper,  |
|   |                              |                                                     | not a query; the helpers    |
|   |                              |                                                     | get a home outside `db/` in |
|   |                              |                                                     | a later step (noted in      |
|   |                              |                                                     | `notes/baseline.md`)        |
+---+------------------------------+-----------------------------------------------------+-----------------------------+

### Pre-existing findings raised by the review (not caused by this PR)

+---+------------------------------+------------------------------------------------------------------+----------------+
| # | Where                        | Finding                                                          | Disposition    |
+===+==============================+==================================================================+================+
| 1 | `connectors/mattermost.ts`,  | Inbound webhooks pick the first organisation's connection, so a  | **later**:     |
|   | `connectors/rocketchat.ts`   | message can be stored under the wrong tenant.                    | #134 (priority |
|   |                              |                                                                  | p1)            |
+---+------------------------------+------------------------------------------------------------------+----------------+
| 2 | `repositories/block-list.ts` | Unsubscribe sets a session-level RLS setting on a pooled         | **later**:     |
|   |                              | connection and swallows errors.                                  | #135           |
+---+------------------------------+------------------------------------------------------------------+----------------+

### Process

- The review found no problem in the tenant-isolation check of the moved queries; the two tenant findings were already in the code before it moved.
- The review run did not switch branches this time.

## #134 fix added to #133 (2026-11-30)

Not reviewed by `/code-review` separately; it is in the same pull request. Found while writing it: the inbound handlers did not leak
messages the way the finding described. `ingestMessage` only stores a message when the chosen organisation has a monitored channel
with that id, so with two organisations the first one's channels worked and every other organisation's messages were silently lost;
a leak needed the same channel id in two organisations. The fix attributes by the monitored channel and drops anything ambiguous.
A separate, worse gap was found: the two webhook endpoints verify no secret, so anyone who knows a monitored channel id can inject a
message into that organisation (filed as #137).


## #137 — webhook secret for Mattermost and Rocket.Chat

- Each connection now gets a random secret at connect time, stored encrypted in the connection's `meta.webhookSecret` (no
  migration) and returned once in the connect response. Both platforms send the outgoing webhook's token in the body;
  `resolveMonitoringOrg` accepts only a channel whose connection's secret matches (constant-time compare).
- A missing or wrong secret, an unmonitored channel, and a connection with no secret all give the same 401 and store
  nothing, so the endpoint does not reveal which channels are monitored. The secret also picks the organisation when two
  share a channel id.
- Existing connections have no secret, so their webhooks are rejected until one is issued:
  `POST /api/connectors/{mattermost|rocketchat}/connections/:id/webhook-secret` (org member, returns the secret once;
  calling it again replaces it). Paste it as the token of the outgoing webhook on the chat server.
- The web app's Mattermost modal sends `{ webhookUrl, channelName }`, which this API route does not accept, and there is no
  Rocket.Chat UI, so these connections can only be made through the API today. Nothing in the web app shows the secret yet;
  that mismatch needs its own issue.
- Tests: `inbound-webhook-attribution.test.ts` (14 cases across both platforms), `webhook-routes.test.ts` (401 vs 200).

## #135 — unsubscribe org setting

- `addUnsubscribeBlock` now sets `app.org_id` and inserts inside one transaction with `set_config(..., true)`, so the
  setting ends with the transaction and cannot reach the next request on a pooled connection. The swallowed `catch` is gone:
  a failure to set the org stops the insert and surfaces as an error.
- Tests: `block-list-repository.test.ts` (transaction-local, order, both failures surface); the existing
  `unsubscribe.test.ts` covers the endpoint against a real database in CI.

## Batch B1 (9 routes), checked locally

Moved the queries of api-keys, dsar, labels, notification-preferences, onboarding, presence, resend-webhook, suppression and
webhooks into repositories (new: api-keys, labels, notification-preferences, dsar, outbound-webhooks, email-bounces; added to
block-list, orgs, channels, users). Per-query check of the `orgId` condition (requirement 10):

- Copied unchanged: every list, get and delete in the nine files kept its `orgId` condition.
- Tightened, same behaviour: five updates and one select that filtered only by an id that had already been read inside the
  organisation now also filter by `orgId` (dsar completion updates, partner anonymisation, webhook `lastTriggeredAt`, delivery
  list). The ids come from rows already scoped to the organisation, so results do not change.
- Cross-organisation, named `...AcrossOrgs`: `hasUserWithEmailDomainInOtherOrgsAcrossOrgs` (onboarding domain check, meant to look
  at other organisations) and `findChannelByExternalIdAcrossOrgs` (resend bounce webhook).
- Finding, not changed here: the resend bounce webhook picks the first channel in any organisation whose external id equals the
  bounced address, so two organisations that share an address can have a bounce recorded, and the address blocked, in the wrong one.
- presence keeps `getUserById`, the existing lookup by id. Left as a user lookup without `orgId` because the route's caller is
  already authenticated; the repository comment explains why that function has no `orgId`.
- Tests: the seven routes' existing tests (68, run against the Supabase test DB) pass; `presence-route.test.ts` and
  `resend-webhook.test.ts` (10) were written first, pass on the old code and again after the move. Lint ceiling 239 to 221.

## Batch B2 (7 routes), checked locally

Moved routing-rules, scheduled-reports, legal-hold, sla, announcement-templates, approval-availability and monitor-partner-mappings
into new repositories (routing-rules, scheduled-reports, legal-holds, sla, announcement-templates, endpoint-monitor-mappings) and
additions to users. Per-query `orgId` check (requirement 10):

- Copied unchanged: every list, get and delete kept its `orgId` condition; the announcement-template visibility rule (shared with the
  organisation, or created by the user) is one helper used by both reads.
- Tightened, same behaviour: legal-hold release and record-count update, sla config update and delete, and the backup-user lookup in
  approval-availability now also filter by `orgId`. The ids come from rows already read inside the organisation.
- Children without an organisation column (`legal_hold_items`, `endpoint_monitor_partner_mappings`) stay scoped through the parent the
  route already checked; the repository comments say so.
- Findings, not changed here (move-only): `POST /api/monitors/:id/partner-mappings` accepts any `partnerId` without checking it belongs to
  the organisation; routing-rules `PATCH` ignores `spaceId`.
- Tests: the existing tests for five routes (68 including the others) pass; `approval-availability-route.test.ts` and
  `monitor-partner-mappings.test.ts` (15) were written first, pass on the old code and again after the move; they use the new
  `helpers/db-chain.ts` stand-in for a query builder. Lint ceiling 221 to 207.

## Batch B3 (5 routes), checked locally

Moved line-credits, viber-credits, whatsapp-credits, lang-variants (including the partner-language route) and invite into repositories.
The three credit routes were near copies, so they share `credit-accounts.ts` keyed by platform (`line`, `viber`, `whatsapp`); the table lookup is
lazy so tests that mock only one platform's tables keep working. New: credit-accounts, lang-variants, partners; additions to channels,
plan-limits and team. Reused: `getAnnouncement`, `getVariantForPlatform`, `getUserById`.

Per-query `orgId` check (requirement 10):

- Copied unchanged: every credit account, transaction and live-channel query filters by `orgId`; lang-variants checks the announcement's
  organisation first (the variant tables have no organisation column of their own, noted in the repository).
- Cross-organisation, named `...AcrossOrgs`: `findAuthUserByEmailAcrossOrgs` (sign-in accounts are global; the public invite flow uses it).
- Findings, not changed here (move-only): the credit `estimate` routes read the announcement's variant by id without checking the
  announcement belongs to the organisation (`variants` has no `orgId`), so the viber or WhatsApp category of another organisation's
  announcement could be read if its id is known; the credit purchase reads the balance and writes the new one without locking, so two
  purchases at the same moment can lose one.
- Tests: whatsapp-credits (13, derived from the viber route test) and invite (8, mocking the database handle so they pass on the old code
  and the new) were written first. line, viber and lang-variants tests pass unchanged. Lint ceiling 207 to 197.

## Batch B4 (6 routes), checked locally

Moved ack-config, ack-escalation, agent-triggers, archive, branded-reach and campaigns. New repositories: ack-configs, ack-escalation,
agent-trigger-rules, message-archive, branded-reach, campaigns; additions to orgs. Reused `getAnnouncement` for the nine announcement
lookups that repeated the same id-and-organisation condition.

Per-query `orgId` check (requirement 10):

- Copied unchanged: configs, triggers, campaigns, archive rows and branded-reach rows keep their `orgId` condition.
- Tightened, same behaviour: `archiveAnnouncement` loaded the announcement by id only; it now uses `getAnnouncement(db, id, orgId)` (the
  caller already passes the organisation). Agent-trigger `lastFiredAt` and webhook-url updates now also filter by `orgId`.
- Cross-organisation, named `...AcrossOrgs`: `findAgentTriggerByIdAcrossOrgs` (the public trigger webhook is identified by the trigger id and
  then its secret, so it cannot filter by organisation first).
- Children without an organisation column (`announcement_acks`, `ack_escalation_contacts/events`, `campaign_announcements`) stay scoped
  through the parent the route checked.
- Finding, fixed in the next commit: `PATCH /api/announcements/:id/ack/:partnerId` looked the confirmation up by announcement and partner id
  only, so a user in one organisation who knew another's announcement and partner ids could mark it done, remove it or nudge it.
- Tests: ack-config, ack-escalation and campaigns tests pass unchanged (they exercise the real database); archive (8), branded-reach (6) and
  agent-triggers (5) were written first, pass on the old code and again after the move. Lint ceiling 197 to 184.

## Batch B5 (7 routes), checked locally

Moved public-branding (through a `system-settings` repository re-export), stats, search, status, export, monitor-rules and team. New
repositories: system-settings, stats, search, platform-status, monitor-rules, data-export; additions to team, users and spaces.

Per-query `orgId` check (requirement 10):

- Copied unchanged: stats, search and the five export queries filter by `orgId` (delivery rows through the announcement join).
- Tightened, same behaviour: monitor-rule update and re-fetch, and the two role updates in team transfer-ownership, now also filter by `orgId`.
- Cross-organisation, named `...AcrossOrgs`: the four public status-page queries (the page summarises every organisation's monitors by
  design) and `getSpaceByIdAcrossOrgs` (the invite email's space names).
- Findings: (1) `POST /api/monitors/:monitorId/rules` never checked that the monitor belongs to the organisation, so a rule could be attached
  to another organisation's monitor; (2) the team invite looked up space names by the `spaceId` in the request body with no organisation
  check, putting another organisation's space name in the invite email; both fixed in the next commit. (3) transfer-ownership changes the old
  and the new owner in two separate updates with no transaction, so a failure between them leaves the organisation without an owner; not
  changed here. (4) The public `/api/status` page returns recent failures (monitor id, status code, error text) from every organisation's
  monitors; not changed here.
- Tests: the existing stats, search, export, team and monitor-rules tests pass against the real test database; `status-route.test.ts` (3) was
  written first and passes before and after. Lint ceiling 184 to 171.

### B5 fixes (next commit)

- Team invite: the spaces in the request body are now checked against the caller's organisation (`getSpace(db, spaceId, orgId)`) before the
  invite is created; a foreign space answers 404 with no invite and no email. This was worse than the name leak noted above: accepting the
  invite adds the person to those spaces with the chosen role, so an organisation admin could invite an email they control into another
  organisation's space as `space_admin` (#143, p0). `getSpaceByIdAcrossOrgs` is removed.
- Monitor rules: `POST` checks the monitor belongs to the organisation first (#144). Tests: `team-invite-spaces.test.ts` (3),
  `monitor-rules-ownership.test.ts` (2); the two refusal cases fail on the old routes.
- Not changed: ownership transfer atomicity and the public status page contents (#145).

## Batch B6 (4 routes), checked locally

Moved security, scim, sms-credits and email-domains. New repositories: sso-configs, scim-tokens, sms-numbers, org-email-domains; additions to
orgs, users, credit-accounts (kind `sms`) and plan-limits. The `getUserById` comment was corrected: it is used by authenticated callers too.

Per-query `orgId` check (requirement 10):

- Copied unchanged: SSO, SCIM token and email-domain queries filter by `orgId`; sms-credits queries filter by `orgId`.
- Tightened, same behaviour: the role checks in security now use `getUserOrgRole(db, userId, orgId)` (user and organisation) instead of the
  user id alone; SCIM user updates, SCIM token `lastUsedAt`, email-domain updates and deletes, and SMS number updates also filter by `orgId`.
- Cross-organisation, named `...AcrossOrgs`: `findScimTokenByHashAcrossOrgs` (a SCIM request carries only a bearer token) and
  `findUserByEmailAcrossOrgs` (SCIM provisioning refuses an address another organisation owns).
- Findings, not changed here (move-only): `PUT /api/security/sso` fetches any URL the caller supplies from the API server (server-side
  request forgery, p1); the SMS number purchase buys the number before the database transaction and checks the balance without a lock (p2).
- Tests: the existing security (14), scim, sms-credits (20) and email-domains (11) tests pass unchanged against the real database or mocks.
  Lint ceiling 171 to 163.

## Batch B7 (3 routes), checked locally

Moved billing, analytics and managed-bots. New repositories: billing, analytics, managed-bot-requests, `admin/managed-bots` (the first file in
`repositories/admin/`, for the admin-token endpoints that work across organisations); `system-settings` also re-exports `getLogoUrl`.

Per-query `orgId` check (requirement 10):

- Copied unchanged: billing and analytics queries are scoped to the organisation (analytics through the joined channel or partner, noted in the
  repository). The cancel flow read the organisation twice; it now reads once and uses that row's plan for the email.
- Tightened, same behaviour: customer cancel of a managed-bot request, and the requester lookup, now also filter by `orgId`.
- Staff queries, named `...ForStaff` and kept in `repositories/admin/`: list, get-pending, mark-fulfilled, mark-rejected, org name and the
  newest-user contact, all used only by the admin-token handlers.
- Finding, not changed here: the billing endpoints have no role check, so any member can start, confirm or cancel a subscription (#148, p2).
- Tests: the existing billing, analytics and managed-bots tests pass unchanged. Lint ceiling 163 to 156.

## Batch B8 (2 routes), checked locally

Moved partners and channels. New: `channel-stats`; additions to partners, channels (`getChannel`, `updateChannel`, space assignments, circuit reset),
reusing `getSpace`, `getOrg` and `getPlatformConnection`.

Per-query `orgId` check (requirement 10):

- Copied unchanged: partner list, get, create, update, delete, portal-token and remove queries; channel get, patch, delete and the onboarding kit.
- Tightened, same behaviour: partner delete and verify-contact updates, the channels-of-a-partner read in delete (it had no `orgId`), and the platform
  connection read in the onboarding kit now filter by `orgId`.
- Children without an organisation column (`channel_space_assignments`, `frequency_log`, `partner_portal_tokens` reads) stay scoped through the
  partner or channel the route checked; the repository comments say so.
- Findings, fixed in the next commit: `POST /api/channels/:channelId/assign` never checked the channel or the space belongs to the organisation,
  and `POST /api/channels/:channelId/spaces` checked the channel but not the space, so a user could attach their channel to another
  organisation's space (or another organisation's channel to theirs); `PATCH /api/channels/:channelId` accepted any `partnerId`.
- Tests: the existing partners and channels tests pass; `channels-route.test.ts` needed its repository mock widened. Lint ceiling 156 to 151.

### B8 fix (next commit)

- Channels: `assign` and `spaces` now check the channel and the space against the caller's organisation, and `PATCH` checks `partnerId`; each answers 404
  otherwise. Test: `channels-ownership.test.ts` (7); the five refusal cases fail on the old routes. `channels-route.test.ts` was updated for the new
  lookups. Found while moving; filed as a p1.

## Batch B9 (3 routes), checked locally

Moved spaces, branding and endpoint-monitors. New: `endpoint-monitors`; additions to spaces (active and non-archived lists, member functions, approval
settings, `spaceExistsInOrg`), announcements (`createDraftCopy`) and orgs (branding, sending domain, custom domain).

Per-query `orgId` check (requirement 10):

- Copied unchanged: space reads and updates, member reads and writes (scoped through the space the route checked), branding and domain updates, monitor
  CRUD, pause, resume, results, history, incidents and maintenance windows (scoped through the monitor the route checked).
- Tightened, same behaviour: maintenance window delete and member lookups keep the parent check; the announcement copy reuses `getAnnouncement` with `orgId`.
- Tests: the existing endpoint-monitors (18, real database), branding (8, real database) and spaces tests pass; spaces needed its repository mocks widened
  and one lookup (`spaceExistsInOrg`) kept as a direct database query because the leave test drives it that way. New tests that pass on both the old and the
  new code: `spaces-management.test.ts` (10) and `branding-domains.test.ts` (6).
- Findings, not changed here (they need a policy decision): the space member, approval and archive endpoints have no role check, so any member can make
  themselves a space admin (p1); branding has no role check and no custom-domain uniqueness check (p2).

## Batch B10 (3 routes), checked locally

Moved saml (sign-in), portal (public partner portal) and ask (AI workspace questions). New repositories: auth-accounts, partner-portal,
workspace-snapshot; additions to sso-configs (`findSsoConfigByEmailDomainAcrossOrgs`, `SsoConfigRow`) and partners (`updatePartnerPreferences`). Reused
`findAuthUserByEmailAcrossOrgs`, `createAppUser`, `findUserByEmailAcrossOrgs`, `getUserById`, `getChannel`, `getPartner`, `listPartnerChannels`,
`getAnnouncement` and `getOrg`.

Per-query `orgId` check (requirement 10):

- Cross-organisation, named `...AcrossOrgs`: the SSO lookup by email domain, the sign-in account and user lookups by email, and the portal token lookup (the
  token alone identifies the partner and organisation).
- Tightened, same behaviour: the portal reads the partner, announcements and channels with the token's `orgId` (it read the partner and announcements by id
  alone), and the token and partner updates also filter by `orgId`.
- Sign-in accounts and sessions are global (authentication library tables); `auth-accounts.ts` says so.
- Findings, not changed here: an organisation can claim any email domain for SSO discovery without proving ownership, and the SAML callback can issue a session
  when the account has no app user (#156, p1); the portal sets the row-level-security organisation for the whole connection, as #135 did before its fix
  (#157, p2).
- Tests written first and passing on the old and the new code: `saml-route.test.ts`, `portal-route.test.ts`, `ask-route.test.ts`. Lint ceiling 145 to 139.

## Batch B11 (2 routes), checked locally

Moved crm (CRM connections and OAuth) and sms-registration (Twilio 10DLC brand and campaign). New repositories: crm-connections, sms-registrations; `selectOrgRow` in
orgs. Both routes had no test; a test file was written first for each and passes on the old and the new code.

Per-query `orgId` check (requirement 10): every connection and registration query filters by `orgId`; the CRM connection upsert is keyed on `(orgId, provider)`.

- Findings, #159 (p1): the CRM OAuth callback trusts `state`, which is only the organisation id, as the organisation to write to, so a signed-in user of one
  organisation can replace another organisation's CRM connection; fixed in the next commit with a check that the state is the caller's own organisation (a signed,
  single-use state and encrypting the stored tokens are still open). #160 (p2): SMS registration has no role check and stores the EIN in plain text.
- Tests: `crm-route.test.ts` (11) and `sms-registration-route.test.ts` (12). Lint ceiling 139 to 135.

## Batch B12 (2 routes), checked locally

Moved mcp (the MCP endpoint for AI agents) and import (bulk CSV and JSON import of partners and channels). New: `workspace-summaries`; additions to api-keys
(`findApiKeyByHashAcrossOrgs`, `touchApiKey`), partners (`importPartner`, `insertPartnerIfNew`), channels (`insertChannelIfNew`) and platform-connections
(`findConnectionForPlatform`). Both routes had no test; a test file was written first for each and passes on the old and the new code.

Per-query `orgId` check (requirement 10): every read filters by `orgId` (delivery and acknowledgement counts through an announcement loaded with `orgId`); the API key
lookup by hash is cross-organisation by nature (a request carries only the key) and is named `...AcrossOrgs`. The key's last-used update and the submit-for-approval update
now also filter by `orgId`.

- Findings (#161, p1; #162, p2): the MCP `create_announcement` tool and the import endpoints take a space id from the caller without checking it belongs
  to the organisation; fixed in the next commit. API key scopes are never checked by the MCP endpoint, and bulk import bypasses the plan channel limit; both open.
- Tests: `mcp-route.test.ts` (11) and `import-route.test.ts` (11). Lint ceiling 135 to 130.

## Batch B13 (personalization), checked locally

Moved personalization. New repository: `personalization` (field definitions, custom field values, segments, designated contacts); `listAllPartners` in partners.
Reused `getSpace` and `getPartner`, which now filter by `orgId` in the query where the route fetched by id and compared the organisation afterwards (same result).

Per-query `orgId` check (requirement 10): field definitions and segments belong to a space, custom field values and designated contacts to a partner, none has an
organisation column; every handler checks the space or partner against the organisation first, and the repository says so.

- Findings, not changed here: `PUT /partners/:partnerId/custom-fields/:fieldDefId` does not check the field definition belongs to the partner's space, so a value can be
  stored against a field definition of another organisation (only the caller's own partner is written); the personalization endpoints have no role check, so any member
  can change field definitions and segments.
- Tests: `personalization-contacts.test.ts` (16) written first, passing on the old and the new code; the existing `personalization.test.ts` (17, real database) passes.
  Lint ceiling 130 to 126.

## Crypto helpers moved to `lib/`

`db/lib/secrets.ts` and `db/lib/oauth-state.ts` became `lib/secrets.ts` and `lib/oauth-state.ts` (no change to their code). `db/index.ts` no longer re-exports them. 23 route
and service files now import them from `lib/`; three that loaded `decryptSecret` with a dynamic `import('../db/index.js')` import it statically. The nine tests that mocked
them through `../db/index.js` mock `../lib/secrets.js` and `../lib/oauth-state.js` instead (same functions, same behaviour). `lib/encrypt.ts` (the BYOK key, a different
format) is separate and untouched. Lint ceiling 126 to 115.

## B14: connector routes (LINE, Viber, SMS, WhatsApp, Slack, Telegram)

The six connector routes no longer import the database or `drizzle-orm`. New repository functions: `listConnectionsForPlatformAcrossOrgs`, `listConnectionSummariesByOrg`,
`renamePlatformConnectionWithMeta` (platform-connections); `addStopBlock` (block-list); `findChannelByExternalId`, `findChannelOnPlatformAcrossOrgs`,
`listChannelSummariesByConnection`, `listChannelsOnPlatformAcrossOrgs`, `markChannelDisconnected` (channels); `repositories/whatsapp.ts` (template status by Meta id, session extension).
Tests written first and passing on the old and the new code: `line-route.test.ts`, `viber-route.test.ts`, `telegram-route.test.ts` (14). `whatsapp-connector.test.ts` and
`telegram-webhook.test.ts` keep their strict repository mocks through `importOriginal`. Slack events were already covered by `slack-events.test.ts`.

- Findings, not changed here (each needs its own `fix:` commit with a test that fails first): the LINE webhook accepts unsigned events when no channel secret is set and attributes
  the message to the first organisation's LINE connection; the SMS webhook signature is optional, so a forged inbound or STOP can be recorded; the Telegram and Slack inbound
  handlers pick the first matching channel across organisations instead of requiring exactly one (`findMonitoredChannelsAcrossOrgs` says the caller must).
- Behaviour kept: the plan lookup for Telegram now uses `getOrgPlan`, whose default is `trial` rather than `starter`; both fall outside the gated plans, so the answers are the same.
- Lint ceiling 115 to 103.

## B14 follow-ups: LINE and SMS webhooks

- LINE: the webhook now refuses every event (503) when `LINE_CHANNEL_SECRET` is unset instead of accepting unsigned ones, and attributes a message to the organisation that owns the
  chat (`findMonitoredChannelsAcrossOrgs`), dropping it when none or more than one does. Before, it used the first LINE connection of any organisation. Tests that fail on the old
  code: `line-route.test.ts` (no secret, owner attribution, two owners). Operators of an existing install must set `LINE_CHANNEL_SECRET`.
- SMS: an inbound reply or STOP is stored only with a valid Twilio signature checked against the receiving connection's token; no signature, no token, or a bad one is ignored.
  Tests that fail on the old code: `sms-webhook.test.ts` (unsigned reply, unsigned STOP, connection without token). `sms-connector.test.ts` used a wrong meta key (`encToken`),
  which the old code never read; it now uses `token` and signs the STOP.
- Still open: Telegram and Slack inbound handlers take the first matching channel across organisations.

## B14d: `byok`, `scim` and `whatsapp-templates`

`repositories/byok.ts` (list without the key, upsert, delete) and the template functions in `repositories/whatsapp.ts` replace the queries in the two routes; `scim.ts` only imported
a type from the database module and now derives it from the repository. BYOK key checking moved into `verifyProviderKey`, which also clears its complexity warning.
`whatsapp-templates-route.test.ts` (10) was written first and passed on the old code; `byok.test.ts` and `scim.test.ts` (real database) pass unchanged.

- Hardening while moving: deleting a template and applying a synced status now also match on `orgId` (before, delete matched on the template id alone after a separate check, and
  sync matched on connection and name; the connection was already checked to be the organisation's).
- Lint ceiling 103 to 97.

## B15: `ack`, `conversations`, `inbound-webhooks`

New `repositories/ack.ts` (look up and mark by token, cross-organisation by design: the token is the credential), `repositories/conversations.ts`, `repositories/rls-bypass.ts`
(the `set_config('app.admin_bypass')` call the public ack link and the staff routes share). All three routes have real-database or mocked tests that pass unchanged
(`ack.test.ts`, `conversations.test.ts` 13, `inbound-webhooks.test.ts` 15, `inbound-webhook-attribution.test.ts`). Lint ceiling 97 to 91.

- Findings, not changed here: the Linear and Jira webhooks skip the signature check when their secret is unset (a warning is logged), and `POST /resolve` is unauthenticated when
  `INBOUND_WEBHOOK_SECRET` is unset, so anyone can reply as, or resolve, a conversation whose id they know. Same pattern as the LINE webhook fixed earlier.

## B16: `announcements`

The queries in `routes/announcements.ts` (draft versions, approval votes, link clicks, corrections, acknowledgements, the duplicate and volume send guards, SMS retry, the space and
user lookups) moved into `repositories/announcement-versions.ts`, `approval-votes.ts`, `corrections.ts`, and additions to `announcements.ts`, `ack.ts`, `delivery.ts` and
`link-clicks.ts`. `announcement-queries.test.ts` (14, real database) was written first and passed on the old code; the existing `announcement*.test.ts` pass unchanged.

- Hardening while moving: every new function that reads by announcement id also matches the organisation (version, vote, click, acknowledgement and failed-delivery reads join
  `announcements.orgId`), and the SMS retry now looks up the connection and the reminder partner contact scoped to the organisation. Reminders read the partner contact in the same
  query instead of one query per partner.
- Lint ceiling 91 to 89. Remaining in this file are complexity and size warnings only.

## B17: `admin` staff accounts, sessions and audit log

`routes/admin.ts` had no tests. `admin-accounts.test.ts` (16, real database, API-key and OTP sign-in) was written first and passed on the old code. The sign-in, invite, reset, session,
admin-user and audit-log queries moved into `repositories/admin/admin-accounts.ts`; the rest of the file (organisations, plans, flags, settings, moderation) still queries directly
and follows in B18 to B20, so the lint ceiling is unchanged for now.

- Finding, not changed here: invite and reset tokens are stored in plaintext in `admin_users`, so a read of that table lets someone set a staff password. They should be stored hashed.

## B18: `admin` organisations, trials, plan configs, users and analytics

`admin-orgs.test.ts` (9, real database) was written first and passed on the old code; the queries moved into `repositories/admin/orgs.ts`. Role gating (support versus super admin),
suspend and trial pause conflicts, trial extension arithmetic and the audit entries are covered. Flags, billing, deletion, impersonation, the approval queue, system settings and
moderation remain (B19, B20); the lint ceiling is unchanged until the file is clean.

## B19: `admin` feature flags, organisation overrides and billing actions

`admin-flags-billing.test.ts` (8, real database, its own flag rows) was written first and passed on the old code; the flag and override queries moved into
`repositories/admin/feature-flags.ts`, and the organisation lookups in the billing routes use `getOrgForStaff`. Deletion, impersonation, the approval queue, system settings and
moderation remain (B20).

## B20: `admin` deletion, impersonation, approval queue, system settings and moderation; rule becomes an error

`admin-staff-actions.test.ts` (7, real database) was written first and passed on the old code; the queries moved into `repositories/admin/staff-actions.ts`. The system-settings
helpers (`getSystemSetting`, the app name and logo, and the cache invalidation) are now exported from `repositories/system-settings.ts`, which also fixes `announcements.ts`
(B16 had left it importing those from the `db` folder). `admin.ts` uses `setRlsBypass`.

- No route imports `drizzle-orm` or the `db` folder. The `no-restricted-imports` layering rule for `src/routes` is now an error (it was a warning, as ADR 0017 planned), so a new
  violation fails CI instead of needing the ceiling. Lint ceiling 89 to 84. `CLAUDE.md` updated. DEV-076 is complete.
- Findings, not changed here: (1) the dual approval for deleting an organisation compares the requester and reviewer by the `X-Admin-Email` header, which the caller sets, so one
  holder of the shared super-admin key can approve their own request by sending a different value; (2) invite and reset tokens are stored in plaintext (see B17); (3) approving a
  deletion runs `delete from orgs` directly, which fails on foreign keys for an organisation with data.

## Security fix: inbound webhooks fail closed

The Linear and Jira endpoints now answer 503 while `LINEAR_WEBHOOK_SECRET` / `JIRA_WEBHOOK_SECRET` is unset (before, they accepted any payload and logged a warning), and
`POST /resolve` answers 503 while `INBOUND_WEBHOOK_SECRET` is unset (before, it was open, so anyone who knew a conversation id and its org id could resolve it, and anyone could post
a Linear or Jira event to send a reply to a partner). Tests that fail on the old code: the three "secret not configured" cases in `inbound-webhooks.test.ts`; the existing cases now
sign their requests. Operators must set the three variables (`.env.example` and `deploy/backend.env.example` say so).

## Security fix: Slack and Telegram inbound handlers

- Slack: `POST /events` now answers 503 while `SLACK_SIGNING_SECRET` is unset (before, it skipped the signature check and accepted any event), and a message is ingested only when exactly one
  organisation monitors the channel (before, the first channel with that id on any organisation won).
- Telegram: a message is ingested only when exactly one organisation monitors the chat (`lib/sole-owner.ts`, shared with Slack).
- Tests that fail on the old code: `slack-events.test.ts` (no secret, two owners), `telegram-route.test.ts` (two owners). The existing Slack cases now sign their requests.
- Still open: the Telegram `/webhook` has no secret-token check at all (`setWebhook` is called without `secret_token`), so anyone who can reach it can post an update for a chat that is
  monitored by exactly one organisation and have it stored as a partner message. A fix needs a `TELEGRAM_WEBHOOK_SECRET`, passed to every `setWebhook` call (including the custom bots),
  and existing custom bots re-registered, so it is a separate change.

## Security fix: WhatsApp webhook fails closed

`POST /webhook` answers 503 while `WHATSAPP_APP_SECRET` is unset (before, it skipped the signature check, so anyone who knew the URL could post a message for any connected number, or
change a template's approval status). Test that fails on the old code: `whatsapp-connector.test.ts` ("refuses every delivery while WHATSAPP_APP_SECRET is not set"); the existing
inbound cases now sign their requests. Operators of an existing install must set `WHATSAPP_APP_SECRET`.

## Security fix: Telegram webhook secret token

`POST /webhook` now requires the `X-Telegram-Bot-Api-Secret-Token` header to equal `TELEGRAM_WEBHOOK_SECRET` (401 otherwise, 503 while the variable is unset), and both `setWebhook` calls pass
that value as `secret_token`. Also, `GET /setup-webhook` compared the caller's key with `ADMIN_API_KEY` without checking that one was set, so with no admin key configured a call
with no header passed; it now refuses. Tests that fail on the old code: three cases in `telegram-route.test.ts`. Operators: set `TELEGRAM_WEBHOOK_SECRET`, then call
`/setup-webhook` once to re-register the webhook with Telegram (until then Telegram sends no secret and every update is refused).

## Security fix: admin invite and reset tokens stored hashed

`admin_users.invite_token` and `reset_token` now hold a SHA-256 hash (`repositories/admin/admin-accounts.ts`); the raw token exists only in the emailed link and is hashed on lookup. A read of
the table no longer yields a link that sets a staff password. Tests that fail on the old code: the invite and reset cases in `admin-accounts.test.ts` (they now take the token from the
email and assert the stored value is its hash). Invites and resets that were pending before this change stop working; resend the invite or request a new reset.

## Security fix: admin deletion approval identity, and deleting an organisation with data

- Approving an organisation deletion now identifies the reviewer from the verified session token (`adminEmail`), never from the `X-Admin-Email` header, and refuses the shared API keys
  (they carry no identity): before, one holder of the shared super-admin key could request a deletion and approve it by sending a different header. The requester is compared with the
  reviewer case-insensitively. The audit log prefers the verified email too.
- Approving a deletion used to mark the entry approved and then run `delete from orgs`, which failed on foreign keys for any organisation with data, leaving an "approved" entry and an
  organisation still flagged as deleting. `repositories/admin/org-purge.ts` now deletes the organisation's rows from every table with an `orgId` (and from tables that block them
  without one), children first, in one transaction, then the organisation; the entry is marked approved only after that succeeds. The approval entry itself is kept as the record.
- Tests that fail on the old code: `admin-staff-actions.test.ts` (shared key with another header, self-approval by a named admin, an organisation with members, spaces, partners, channels,
  announcements and deliveries). The approve and reject cases now sign in as a named super admin.

## Security fix: Resend bounce webhook (#139)

The bounce webhook now (1) answers 503 while `RESEND_WEBHOOK_SECRET` is unset (before, it skipped the signature check, so anyone could post a bounce and have an address blocked for an
organisation), and (2) attributes a bounce only to the organisation that has an email channel for the address: it matches email channels only (before, any platform's channel with that
external id) and drops the event when more than one organisation matches (before, the first). Tests that fail on the old code: the two-organisation and no-secret cases in
`resend-webhook.test.ts`. Operators must set `RESEND_WEBHOOK_SECRET`.

## Security fix: endpoint monitors check ownership of partner and alert channels (#164)

`POST /api/endpoint-monitors` now looks up `partnerId` with the caller's organisation (`getPartner`) and counts the `alertChannelIds` among the organisation's channels
(`countOrgChannelsAmong`), answering 404 otherwise; before, it stored whatever ids it was given. `PATCH` accepts the same two fields in its schema but never stores them, so it has
nothing to check. Tests that fail on the old code: `endpoint-monitors-ownership.test.ts` (foreign or unknown partner, foreign or unknown channel).

## Security fix: bulk import respects the plan channel limit (#162)

The four channel imports (`email-channels`, `sms-channels`, `email-contacts`, `sms-contacts`) now start from the room the plan has left (`getRemainingChannelCapacity`), use one slot per channel
actually inserted (`insertChannelIfNew` now says whether it inserted), and refuse the remaining rows with "channel limit reached for your plan, upgrade to import more" (no partner is created
for a refused row). Before, up to 500 channels per request were added with no limit, so the Starter 20-channel cap could be bypassed. The space check from the earlier part of this
issue was already in place. Tests that fail on the old code: the three "plan channel limit" cases in `import-route.test.ts`.

## Security fix: MCP tools check the API key's scopes (#161)

Each MCP tool now needs a scope on the key (`read:announcements`: list_announcements, get_delivery_stats, check_ack_progress, get_conversation_summary; `read:channels`: list_channels,
list_partners, list_spaces; `write:announcements`: create_announcement, submit_for_approval, the scopes offered in Settings → API keys). A call without the scope is refused (JSON-RPC
-32001) before any query, and `tools/list` shows only the tools the key may call. Before, scopes were stored and never read, so a key made read-only could still create announcements and
submit them for approval. The space ownership check from the earlier part of this issue was already in place. Tests that fail on the old code: the four "API key scopes" cases in
`mcp-route.test.ts`. Existing keys keep working for the tools their scopes cover; a key that only has `read:reminders` or `write:reminders` can no longer call any MCP tool.

## Security fix: CRM OAuth state is signed, and CRM tokens are encrypted (#159)

- The OAuth `state` was the organisation id, so a signed-in user could finish a CRM connection onto another organisation if they knew its id (the earlier partial fix only required the id to equal the
  caller's own). It is now `generateOAuthState(userId)`: signed, valid 10 minutes, and accepted only for the same signed-in user, who lands on their own organisation. A plain organisation id,
  another user's state and a forged signature are all refused before the provider is contacted.
- `crm_connections.meta.access_token` (OAuth tokens and Airtable personal access tokens) is stored with `encryptSecret`, like the chat connectors. `decryptStoredSecret` (api) and `readToken`
  (worker `crm-sync`) decrypt it and pass plaintext through unchanged, so connections saved before this change keep working and become encrypted the next time they are connected.
- Not done: single-use state (the state is stateless and can be replayed within its 10 minutes by the same user, who can only attach their own CRM to their own organisation).
- Tests that fail on the old code: `crm-route.test.ts` (plain/foreign/forged state, encrypted storage, reading both forms) and the new worker `crm-sync-token.test.ts`.

## Security fix: customer-supplied URLs in the API go through the private-address guard (#152, API side)

`lib/safe-fetch.ts` gains `safeFetch(url, init)`: any method, headers and body (a `FormData` gets its boundary), a standard `Response` back, the same check as `fetchPublicHttpsText` on the address
actually connected to (so a name that resolves to a private address, DNS rebinding included, is refused), https only unless the caller passes `allowHttp`, no redirects unless asked (a webhook that
redirects is not followed). Now used for: the outbound-webhook test send, the agent-trigger test send, the endpoint monitor test (`allowHttp`, follows GET/HEAD redirects, each hop checked), and the Mattermost
and Rocket.Chat server calls. Before, each used `fetch`, so a customer could point them at `127.0.0.1` or the cloud metadata address and read the answer. The Discord webhook connector now accepts only
Discord's own webhook address (`discord.com`, `discordapp.com`, `ptb.` and `canary.`, https, under `/api/webhooks/`). Self-hosted Mattermost or Rocket.Chat on a private network needs
`ALLOW_PRIVATE_OUTBOUND=1`, as the SSO metadata fetch already does. Tests that fail on the old code: the 17 cases in `ssrf-guard.test.ts`; `safe-fetch.test.ts` covers `safeFetch` itself.
Also fixed: `email-contacts.test.ts` was missing a mock for the import channel limit added earlier (I had only run the `import*` files then).
Worker side (monitor checks, senders, attachment downloads) follows in its own commit.

## Security fix: customer-supplied URLs in the worker go through the same guard (#152, worker side)

`worker/src/lib/safe-fetch.ts` (the same guard, inlined as each app is self-contained) now carries: outbound webhook deliveries, endpoint monitor checks (`allowHttp`, GET/HEAD redirects followed
with each hop checked), the Mattermost, Rocket.Chat, Teams, Google Chat and Discord webhook and server sends, the attachment downloads in the Discord and email senders (up to 25 MB), and the
message edits that call a Mattermost or Rocket.Chat server or a Teams service URL. Fixed hosts (Slack, Telegram, Meta, Twilio, Microsoft Graph, Discord's API) stay on `fetch`. Tests that fail on
the old code: `worker/src/__tests__/ssrf-guard.test.ts` (nine sender cases; the two `safeFetch` cases cover the helper); the existing sender tests route `safeFetch` to their stubbed `fetch`.
`ALLOW_PRIVATE_OUTBOUND=1` (now documented in the worker and deploy env examples) lets a self-hosted install reach a private chat server. #152 is complete.

## Security fix: SAML email domains need DNS proof, and the SAML callback checks the organisation (#156)

- An organisation could claim any email domain (`PUT /api/security/sso` saved `emailDomain` from the request) and `GET /api/auth/saml/discover` then sent people at that domain to its identity provider. Now a
  domain is saved unverified (new column `sso_configs.email_domain_verified`, migration 0074; existing claims start unverified, so each organisation re-verifies once), `PUT` answers with the TXT record to add
  (`_channelops.<domain>` = `channelops-verify-sso=<orgId>`), `POST /api/security/sso/verify-domain` checks it, and `discover` only finds verified domains. A domain another organisation has verified is refused
  (409); a claim that was never verified is released to the next claimant; changing the domain resets verification.
- The callback now refuses (`saml_domain_mismatch`) any asserted email outside the organisation's verified domain, and an existing sign-in account with no app user row (before, that case skipped the organisation
  check and a session was issued).
- Also found and fixed: the SAML routes were mounted after Better Auth's `/api/auth/*` catch-all, so `discover`, `login` and `callback` never reached them in the running app (the route tests mounted the router
  directly). They are now mounted before it, and `sso-domain-claim.test.ts` goes through the real app.
- Tests that fail on the old code: four new cases in `saml-route.test.ts` and `sso-domain-claim.test.ts` (6, real database). Not done: the web SSO settings page does not yet show the DNS record or a verify button (it
  belongs with #158's web work); until it does, an admin can read the record from the `PUT` and `GET /api/security/sso` responses.

## Web: Space access rules, custom domain, SSO domain proof (#158, and the web part of #156)

- Spaces directory (`/spaces`): Join shows only on a Space that is open to join (the Org Owner can join any), the others say "By invitation"; "+ New Space" shows only to an Org Owner or Admin; a refused join, leave
  or create now shows the API's message instead of failing silently. `spaces-directory.test.tsx` (4) fails on the old page.
- Settings → Spaces: an "Open to join" switch on each active Space (`openToJoin` added to the `Space` type and to `spaces.update`), with the API's message on a 403.
- Settings → Branding: the custom domain section is disabled for anyone but the Org Owner, with a note (the rest of Settings is already limited to Org Owners and Admins by the settings layout, so the branding and
  email-domain controls need no further hiding).
- Settings → Security: the SSO email domain shows Verified or Not verified yet, with the DNS host and value to add and a "Check DNS record" button (`security.verifySsoDomain`); `GET /api/security/sso` now returns
  `domainVerification` for it.
- Not done: prompting for a second Space Admin before turning on approval mode (the web has no approval-mode switch or Space member screen yet, so there is nowhere to put it); hiding the per-Space controls from a
  Space Admin who is not an Org Admin (those people cannot open Settings at all today). Not checked in a browser here: the pages were checked by component test, typecheck and lint only.

## Web: per-Space settings page for Space Admins

`/spaces/[id]/settings` is outside `/settings`, so a Space Admin who is not an Org Admin can reach it. It shows to the Space's Space Admins, Org Admins and the Org Owner (anyone else sees a plain notice and no controls) and has the
details, "Open to join", "Require approval" (with a prompt for a second Space Admin when the Space has only one, which can be overridden with "Turn on anyway") and members (add, change role, remove, with the API's message
when refused). Behind it: `GET /api/spaces` and `/directory` return the caller's `myRole`, and `GET /api/spaces/:id/member-candidates` lists the people a manager can add. The Spaces directory links to it for those
who can manage a Space. Tests: `space-settings.test.tsx` (7), `spaces-directory.test.tsx`, `space-roles.test.ts` (api, real database).
Checked in a browser against the local api and web with a throwaway account (since removed): the directory, the settings page layout, the second-Space-Admin prompt, and that "Turn on anyway" and "Open to join" save.
Later checked in a browser too (throwaway accounts, since purged): adding a member, changing a role and removing a member all persisted; a Drafter opening the page sees only the plain notice; Settings → Security shows
the unverified domain with the DNS record and "Check DNS record" reports that the record could not be found; Settings → Branding loads (the custom domain is plan-gated on the test organisation, so the owner-only rule
there is covered by the component test only).

## OAuth state is single-use (CRM and Slack callbacks)

The OAuth `state` was stateless and valid for 10 minutes, so a captured callback URL could be replayed within that window. `consumeOAuthState` (`lib/oauth-state.ts`) now verifies the state and records its hash in the new
`oauth_state_uses` table (migration 0075; `repositories/oauth-states.ts`); a second use of the same state is refused. Rows older than an hour are deleted as new ones are written. Wired into `routes/crm.ts` and the
Slack callback. Tests: `oauth-state-single-use.test.ts` (real database), a replay case in `crm-route.test.ts` and the new `slack-callback.test.ts`. The other connectors take a different path (they do not use this state).
Deploy: run migration 0075.
