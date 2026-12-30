# Lint baseline for DEV-076

api ceiling (`--max-warnings`), with the warning mix, measured by `npx eslint .`:

+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| After                                               | Ceiling | complexity | max-lines | route imports of            |
|                                                     |         |            |           | `drizzle-orm` or `db/*`     |
+=====================================================+=========+============+===========+=============================+
| DEV-074 (start of this unit)                        | 347     | 87         | 4         | 256 (173 real + 83          |
|                                                     |         |            |           | `database.js`)              |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| PR 1 (rule narrowed, nothing moved)                 | 264     | 87         | 4         | 173                         |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch A (PR 2): 14 route files moved                | 239     | 87         | 4         | 148                         |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B1: 9 route files moved                       | 221     | 87         | 4         | 130                         |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B2: 7 route files moved                       | 207     | 87         | 4         | 116                         |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B3: 5 route files moved                       | 197     | 87         | 4         | 106                         |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B4: 6 route files moved                       | 184     | 87         | 4         | 93                          |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B5: 7 route files moved                       | 171     | 87         | 4         | 80                          |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B6: 4 route files moved                       | 163     | 87         | 4         | 72                          |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B7: 3 route files moved                       | 156     | 87         | 4         | 65                          |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B8: 2 route files moved                       | 151     | 87         | 4         | 60                          |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B9: 3 route files moved                       | 145     | 87         | 4         | 54                          |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B10: 3 route files moved                      | 139     | 87         | 4         | 48                          |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B11: 2 route files moved                      | 135     | 87         | 4         | 44                          |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B12: 2 route files moved                      | 130     | 87         | 4         | 39                          |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Batch B13: personalization moved                    | 126     | 87         | 4         | 35                          |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+
| Crypto helpers moved from `db/` to `lib/` (23 files | 115     | 87         | 4         | 24                          |
| import them)                                        |         |            |           |                             |
+-----------------------------------------------------+---------+------------+-----------+-----------------------------+

Batch A moved the queries out of ai, audit, me, push, unsubscribe, link-tracking, emergency-stop, health, whatsapp-profile and the
discord, google-chat, mattermost, rocketchat and teams connectors (25 warnings fewer). What is left in those files that are still
flagged: imports of `encryptSecret`, `decryptSecret`, `generateOAuthState` and `verifyOAuthState` from `db/index.js` (crypto and OAuth
state helpers, not queries). They need a home outside `db/`, and the tests that mock `../db/index.js` need updating with them, so that
is a separate step. Three routes had no test (ai, link-tracking, whatsapp-profile) and got route tests first.


Batch B1 moved api-keys, dsar, labels, notification-preferences, onboarding, presence, resend-webhook, suppression and webhooks (18 warnings
fewer). presence and resend-webhook had no test and got one first. byok stays for the crypto-helper step.

Batch B2 moved routing-rules, scheduled-reports, legal-hold, sla, announcement-templates, approval-availability and monitor-partner-mappings
(14 warnings fewer). approval-availability and monitor-partner-mappings had no test and got one first. inbound-webhooks and the WhatsApp
connector are held back: they look up organisations on unauthenticated webhook requests and get their own pass.

Batch B3 moved line-credits, viber-credits, whatsapp-credits, lang-variants (with the partner language route) and invite (10 warnings fewer). The three
credit routes now share one repository (`credit-accounts.ts`). whatsapp-credits and invite had no route test and got one first. `ack`,
`conversations`, `inbound-webhooks` and the WhatsApp connector are held back: the first and last two do organisation lookups on public or
unauthenticated requests, and conversations is larger.

Batch B4 moved ack-config, ack-escalation, agent-triggers, archive, branded-reach and campaigns (13 warnings fewer). agent-triggers, archive and
branded-reach had no test and got one first.

Batch B5 moved public-branding, stats, search, status, export, monitor-rules and team (13 warnings fewer). status had no test and got one first; the
others are covered by tests that run against the real test database.

Batch B6 moved security, scim, sms-credits and email-domains (8 warnings fewer), all covered by existing tests. sms-credits shares `credit-accounts.ts`
with the LINE, Viber and WhatsApp routes (kind `sms`). billing is next (Stripe-heavy).

Batch B7 moved billing, analytics (ten aggregate queries, mapping left in the route) and managed-bots (customer queries in `managed-bot-requests.ts`, staff
queries in `repositories/admin/managed-bots.ts`), 7 warnings fewer, all covered by existing tests.

Batch B8 moved partners and channels (5 warnings fewer), both covered by tests. `channels-route.test.ts` mocked the whole channels repository, so its mock now
keeps the real functions it does not list (the same fix as the credit routes).

Batch B9 moved spaces, branding and endpoint-monitors. spaces had mock-based tests for only part of its endpoints, and branding for most; tests for the
uncovered endpoints (spaces members, approval settings, archive, unarchive, cross-space send; branding email-domain verify and delete, custom-domain
get, verify and delete) were written first-class and pass on both the old and the new code.

Batch B10 moved saml, portal and ask, all three untested before: each got a test file first, run against the old code and again after the move (saml-route 8,
portal-route 8, ask-route 5).

Batch B11 moved crm and sms-registration, both untested before: each got a test file first, passing on the old and the new code (crm-route 11, sms-registration-route 12).

Batch B12 moved mcp and import, both untested before: each got a test file first, passing on the old and the new code (mcp-route 11, import-route 11).

Batch B13 moved personalization (field definitions, custom field values, segments, designated contacts). Its existing test covered field definitions and segments
against the real database; custom field values, designated contacts and the verification pings had none, so `personalization-contacts.test.ts` (16) was written first
and passes on the old and the new code.

The crypto helpers (`encryptSecret`, `decryptSecret`, `generateOAuthState`, `verifyOAuthState`) moved from `db/lib/` to `lib/secrets.ts` and `lib/oauth-state.ts`.
They are not queries, and every connector route and service imported them through `db/index.js`, which the route rule flags. 23 source files changed their import and
nine tests that mocked them through the database module now mock the two lib modules. Eleven warnings fewer.

LINE, Viber, SMS, WhatsApp, Slack and Telegram connector routes moved (B14). Lint ceiling 115 to 103.

`byok`, `scim` and `whatsapp-templates` moved (B14d). Lint ceiling 103 to 97.

`ack`, `conversations` and `inbound-webhooks` moved (B15). Lint ceiling 97 to 91.

`announcements` (B16) and the whole of `admin` (B17 to B20) moved. No route imports `drizzle-orm` or the `db` folder any more. Lint ceiling 91 to 84; the route restriction is now an error.
