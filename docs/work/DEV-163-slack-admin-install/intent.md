---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-24
branch: feat/dev-163-slack-admin-install
adr: none
implements: []
external_refs: ["#559", "DEV-163", "SAAS_PRD.md 7 Connectors"]
---

# Intent: A Slack workspace admin can finish the install, and the owner can send the request without emailing

## Problem
Only a Slack workspace admin can install an app in a workspace. Many ChannelOps owners are not one. Settings > Integrations > Slack has "Can't install? Send a request to your Slack workspace admin", and it does not work for a real admin:

- It emails the admin a link (`POST /api/connectors/slack/install-request`). The link carries a signed token for the **sender**. When Slack sends the admin back (`GET /api/connectors/slack/callback`), the API requires a ChannelOps session and checks that the signed-in user is the sender (`consumeOAuthState`) and an Org Admin. An admin with no ChannelOps login is sent to sign-in and the install fails. The token also expires after 10 minutes, so an email read later fails too.
- There is no way to send the request yourself (in Slack, chat or in person) without giving ChannelOps the admin's email address.
- The page says "Request sent!" whenever the network call does not throw. If the server answers with an error (for example email is not configured, 503), it still says sent. The server also ignores a failed email send and answers ok.
- The option is a small collapsed line, easy to miss, and does not say who it is for.

This was found while adding the same help for Telegram (a message the owner copies and sends to a group admin, PR #556).

## Proposed outcome
- Next to the email option there is a "Copy link and message" option. It gives a ready message with a `[workspace name]` placeholder and an install link. No email address is given to ChannelOps.
- A workspace admin who is not a ChannelOps user can open that link, approve in Slack, and the workspace is connected to the owner's organisation. The link works for days, not minutes, and can be used once.
- The owner sees which workspace connected through their link and can cancel a link that is still waiting.
- The email option keeps working, uses the same kind of link, and says honestly when it could not send.
- The card says in plain words who the option is for.

## Affected users and systems
- Users: Org Owners and Org Admins connecting Slack who are not Slack workspace admins; the Slack workspace admin who finishes the install; the owner as reviewer.
- Systems: api (`routes/connectors/slack.ts` install-request and callback, `lib/oauth-state.ts`, a place to keep a pending install link, probably one migration, `services/email-templates.ts`); web (`settings/integrations/page.tsx` Slack card, a new component like the Telegram `telegram-waiting-steps.tsx`); `SAAS_PRD.md` section 7 connectors; deploy docs only if a new setting is needed.
- Governing ADRs: 0017 (layering, repositories take `orgId`), 0028 (Space roles, a link may name a Space), 0029 (no feature held back by plan). A decision about how an unauthenticated link may attach a workspace to an org probably needs a new ADR in the spec.

## Constraints
- Security: today the callback proves who is connecting by their session. A link that works without a ChannelOps login moves that proof to the link itself, so whoever holds the link can attach their Slack workspace to the organisation until it is used or expires. It needs to be single-use, short-lived (days), tied to one org and Space, cancellable, and visible to the owner. The spec must say this and the owner decides.
- Plain language in the UI: no "OAuth", "token", "state".
- Migrations need UP and DOWN and replay on an empty database. Tenant rows go through repositories with `orgId`.
- API and web change together, so they release together.
- Light theme only, CSS variables; a browser walk-through before each PR is done. I cannot run a real Slack install here, so the end-to-end proof needs the owner or a Slack test workspace.

## Open questions
- [ ] 1. Which options should the card offer for a non-admin: (a) copy link and message only, (b) email only (today), or (c) both? My recommendation: (c), with copy first because it needs no address. Owner: owner.
- [ ] 2. How long should the link last and how many times can it be used? My recommendation: 7 days, one use, and the owner can cancel it. Owner: owner.
- [ ] 3. When the admin finishes, should the workspace connect straight away (recommended: the owner sees it in the list with a note, and can disconnect), or wait for the owner to confirm it first? Confirming is safer but adds a step. Owner: owner.
- [ ] 4. Should the link carry the Space the owner is in, so the workspace lands in that Space (as the current install does)? My recommendation: yes. Owner: owner.
- [ ] 5. Scope: Slack only (recommended), or also Discord and the other connectors that need an admin (Discord already offers a send-only webhook for "no Manage Server permission")? I recommend filing the others as backlog issues. Owner: owner.
- [ ] 6. The "Request sent!" error handling and the unreliable email send are bugs in their own right. Fix them in this unit (recommended) or separately? Owner: owner.

## Acceptance
- A person who is not a Slack admin can copy a message and link from Integrations, send it themselves, and a workspace admin with no ChannelOps login can finish the install from it.
- The owner can see the connected workspace and cancel a link that has not been used.
- The page never says a request was sent when it was not.

## Owner decisions

Accepted on 2026-12-24 with my recommendation on every open question:

1. The card offers both: copy link and message first, email second.
2. The link lasts 7 days, can be used once, and the owner can cancel it.
3. The workspace connects as soon as the admin finishes; the owner sees it in the list with a note and can disconnect it.
4. The link carries the Space the owner is in.
5. Slack only; Discord and the other connectors that need an admin become backlog issues.
6. The false "Request sent!" message and the ignored email failure are fixed in this unit.
