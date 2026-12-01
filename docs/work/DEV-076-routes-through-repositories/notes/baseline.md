# Lint baseline for DEV-076

api ceiling (`--max-warnings`), with the warning mix, measured by `npx eslint .`:

| After | Ceiling | complexity | max-lines | route imports of `drizzle-orm` or `db/*` |
|---|---|---|---|---|
| DEV-074 (start of this unit) | 347 | 87 | 4 | 256 (173 real + 83 `database.js`) |
| PR 1 (rule narrowed, nothing moved) | 264 | 87 | 4 | 173 |
| Batch A (PR 2): 14 route files moved | 239 | 87 | 4 | 148 |
| Batch B1: 9 route files moved | 221 | 87 | 4 | 130 |

Batch A moved the queries out of ai, audit, me, push, unsubscribe, link-tracking, emergency-stop, health, whatsapp-profile and the
discord, google-chat, mattermost, rocketchat and teams connectors (25 warnings fewer). What is left in those files that are still
flagged: imports of `encryptSecret`, `decryptSecret`, `generateOAuthState` and `verifyOAuthState` from `db/index.js` (crypto and OAuth
state helpers, not queries). They need a home outside `db/`, and the tests that mock `../db/index.js` need updating with them, so that
is a separate step. Three routes had no test (ai, link-tracking, whatsapp-profile) and got route tests first.


Batch B1 moved api-keys, dsar, labels, notification-preferences, onboarding, presence, resend-webhook, suppression and webhooks (18 warnings
fewer). presence and resend-webhook had no test and got one first. byok stays for the crypto-helper step.
