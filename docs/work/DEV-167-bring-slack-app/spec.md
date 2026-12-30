---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-26
---

# Spec: Bring a Slack app you already use into ChannelOps

A guided flow under Platforms → Slack lets an Org Owner or Org Admin move a Slack app that already runs elsewhere into
ChannelOps. It says plainly what will stop working in the old system, shows every permission, event and address the app
needs (with a ready-to-paste Slack app manifest), tells the person which permissions Slack did not grant, and then lets
them add channels with one audience for the batch. One missing piece is built on the server: today an own app has an
Events address but no Interactivity address, so button taps from an own app's messages reach nobody.

## Requirements
1. A row "Move a Slack app you already use here" in the Slack card (Org Owner and Org Admin only), opening a four-step flow: The app, Set it up in Slack, Install, Channels.
2. Step 1 takes a name for the app here, Client ID, Client Secret and Signing Secret (as the own-app form does today, secrets never shown again). Before the person can continue, the flow says: Slack allows one address per feature, so when the person points the app's Events and Interactivity addresses at ChannelOps, replies to announcements, channel and app-removal events and button taps go to ChannelOps only, and the old system stops getting them. Sending messages with the same app keeps working. Continue needs a tick "I understand, and the old system does not need these."
3. Step 2 shows, each with a copy button: the permissions (scopes) the app needs, the bot events to subscribe to, the Redirect URL, the Events Request URL, the Interactivity Request URL, and one Slack app manifest that holds all of them. It says to paste the manifest under the app's App Manifest page, or to enter the lists by hand if the person prefers.
4. A new address `POST /api/connectors/slack/apps/:id/interactions` receives button taps for that app. It is found by the id in the address, checked with that app's own signing secret before the body is read, and handled exactly as the shared app's taps are (`handleSlackConfirm`). A tap for an unknown app answers 404, a bad signature 403, an old request 400.
5. Step 3 installs the app (the existing install link). When it returns, the flow shows the workspace's name and lists any permission in the required list that Slack did not grant, with the plain instruction to add it in Slack and install again. Granted permissions come from what Slack returned at install (`grantedScopes`), through a new `GET /api/connectors/slack/apps/:id/setup` (Org Owner and Org Admin; an app of another organisation answers 404).
6. Step 4 lists the channels Slack lists for the workspace (the existing channel list). A channel the app is not a member of is shown as "Invite the app first" and cannot be added until it is; a public channel can be joined by ChannelOps when the permission to join was granted. The person picks channels, one audience for the batch (an existing one, or a new name; the existing audience buttons from #713), and Live or Test. A live batch with no audience is refused before anything changes (ADR 0032).
7. Confirming names the app (not the workspace alone). The result lists each channel as added or with its reason.
8. Plain language throughout; no scope or event name appears without a short plain description beside it.
9. Nothing changes in ChannelOps until step 1 is saved, and nothing changes in the old system by anything we do: only the person changes the addresses in Slack, and the flow says so.

## Design
### Data
No migration. The own-app connection already stores `grantedScopes`, `teamName`, `botUserId` and the encrypted keys in `meta`.

### Interfaces
- Routes: `POST /api/connectors/slack/apps/:id/interactions` (called by Slack, no sign-in); `GET /api/connectors/slack/apps/:id/setup` returns `{ installed, teamName, missingScopes: string[] }`. Both in `api/src/routes/connectors/slack-own-apps.ts`, logic in `api/src/services/slack-own-app.ts` and `slack-own-app-events.ts` (routes stay HTTP only).
- The scope list, bot-event list and manifest come from one list in `slack-own-app.ts` (`OWN_APP_SCOPES` already exists), so the install link, the on-screen lists and the manifest cannot drift apart. The setup route also returns the manifest and the three addresses so the page does not build them.
- Web: a `BringSlackAppFlow` component (same shape as `BringBotFlow`), reusing the audience buttons, `CopyField`, `StepCard` and the channel picker. Wording is plain: "Permissions", "Events", "Buttons".
- No new environment variable.

### Role and route matrix
+-------------------------------+--------------+--------------+---------+---------+----------+-------------+-----------+
| Route                         | Needs        | No           | Viewer  | Drafter | Operator | Space Admin | Org Admin |
|                               |              | membership   |         |         |          |             |           |
+===============================+==============+==============+=========+=========+==========+=============+===========+
| `GET /apps/:id/setup`         | Org Admin or | 404          | refused | refused | refused  | refused     | allowed   |
|                               | Owner        |              |         |         |          |             |           |
+-------------------------------+--------------+--------------+---------+---------+----------+-------------+-----------+
| `POST /apps/:id/interactions` | Slack's      | n/a          | n/a     | n/a     | n/a      | n/a         | n/a       |
|                               | signature    |              |         |         |          |             |           |
+-------------------------------+--------------+--------------+---------+---------+----------+-------------+-----------+

The interactions route has no role: like `/events` it is called by Slack and trusts only the app's own signing secret. It is added to `connector-access-rules.test.ts` as a public signed route, and `setup` to the role matrix.

## Policy check
+---------------------------------------+--------+---------------------------------------------------------------------+
| Policy                                | Result | Note                                                                |
+=======================================+========+=====================================================================+
| Consistent with SAAS_PRD.md (or the   | pass   | PRD 5.1 gets a "Moving a Slack app" subsection in the same unit     |
| departure is stated)                  |        |                                                                     |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Locked stack and accepted ADRs not    | pass   | 0033/0034 (own app keeps its name and picture) unchanged            |
| contradicted, or a new ADR            |        |                                                                     |
+---------------------------------------+--------+---------------------------------------------------------------------+
| CLAUDE.md product rules hold          | pass   | live channels need an audience (ADR 0032); plain language           |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Layering                              | pass   | routes HTTP only; lists and manifest built in a service             |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Migrations                            | n/a    | none                                                                |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Tenant isolation                      | pass   | `setup` loads the app through the caller's organisation; another    |
|                                       |        | organisation's app is a 404                                         |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Access: role-by-route table           | pass   | see above                                                           |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Secrets stay out of code, logs,       | pass   | the signing secret is read only to check a signature; no secret is  |
| images, telemetry                     |        | returned                                                            |
+---------------------------------------+--------+---------------------------------------------------------------------+
| API contract change: api and web      | pass   | two new routes; web and api ship together                           |
| released together                     |        |                                                                     |
+---------------------------------------+--------+---------------------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD    | pass   | PRD 5.1; `deploy/RUNBOOK.md` stays the shared-app guide             |
| updated                               |        |                                                                     |
+---------------------------------------+--------+---------------------------------------------------------------------+
| Decision made or changed (ADR)        | no     |                                                                     |
+---------------------------------------+--------+---------------------------------------------------------------------+

## Flagged concerns
- We cannot preview or undo the move: pointing the app's addresses at ChannelOps is done by the person in Slack. The warning in step 1 is the only guard, so its wording matters and the owner should read it in the browser walk.
- Whether reinstalling an already-installed app keeps the same bot token cannot be told from our code. The flow makes no promise about it; it is tried once on a real workspace in the browser walk and recorded in the plan.
- Verifying the flow needs a real Slack app and workspace from the owner (client keys are pasted by the owner, never typed by us).

## Open questions resolved
- Scope list and manifest: yes, both (owner).
- Private channels: listed as "Invite the app first" (owner).
- Does our own-app service handle button taps? No. Own apps have only `/events`; the shared app's `/interactions` uses one environment secret. Requirement 4 adds it.
- Can we read the granted scopes? Yes. The install stores what Slack returned (`grantedScopes`); requirement 5 compares it with the required list.
- Same bot token on reinstall: open, to be tried on a real workspace (see flagged concerns).

## Out of scope
- Stopping or changing the old system; moving more than one app at once; importing history; Slack apps made by ChannelOps (the shared app); changing which scopes ChannelOps asks for.

## Amendments
The plan's Deviations log supersedes this spec where they differ:
- Requirement 6: Slack lists only the private channels an app is already in, so there is no "Invite the app first" label. The picker's hint says how to add the app to a channel.
- Interfaces: `GET /api/connectors/slack/apps/:id/setup` returns the full lists, the three addresses and the manifest, as well as the workspace name and missing permissions.
- Requirements 4 to 7: the install returns to the existing channel picker, which carries the installed-in line and the missing permissions; the separate confirm step is replaced by that line.
