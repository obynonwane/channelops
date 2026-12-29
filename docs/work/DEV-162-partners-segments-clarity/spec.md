---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-23
external_refs: ["#544", "DEV-162", "SAAS_PRD.md 29 Dynamic Partner Segments", "SAAS_PRD.md 47.15 Audiences", "SAAS_PRD.md 7.1"]
---

# Spec: Partners and Segments say what they are for, and a channel can be made a test channel

Reading the code for the intent turned up three things that change the plan. A customer cannot make a channel a test channel anywhere in the web app, so the setup step "Add a test channel" cannot be done. A channel cannot be linked to a partner in the web app either, so a partner's channel count is always zero. And a segment today does nothing except show how many partners match: the "notify when someone joins" part exists only as a database column and a background job that no screen or route can turn on. This spec therefore adds two small controls (Live or Test on a channel, and linking a channel to a partner), adds tags to the Add partner form, and rewrites the explanations so they say only what is true.

## Requirements

**Tags (item 18)**
1. The Add partner form has a "Tags" field. Tags are typed separated by commas or semicolons, trimmed, empty ones dropped, repeats (ignoring capitals) removed, at most 20 tags of at most 40 characters each. The server enforces the same limits.
2. While typing, tags already used in the Space are offered as suggestions (the 50 most used). Picking one adds it.
3. The Edit partner view shows the same field, so tags can be changed after the partner is added.
4. A partner added by hand with a tag matches a segment rule "Tags is <tag>".

**Partners (item 19)**
5. The Partners page says, in one line under the title: "A partner is a company or person you work with. Link their channels to them to see who you have messaged and how often." A "What is this for?" opens in place and says: what a partner holds (name, contact, tags, custom fields, designated contacts), what linking channels gives (a count of channels, who was confirmed, last contacted), that segments group partners, and "You send announcements to channels, not to partners, so you can send without adding any."
6. The partner page has "Link a channel": a list of this Space's channels not yet linked to a partner, and "Unlink" beside each linked channel. This uses the existing `PATCH /api/channels/:id` `partnerId`.
7. The Partners discovery banner ("Send to exactly the right partners... then target them in a single announcement") is replaced with a true one that links to `/segments` (the `/segments/new` link it uses today does not exist).

**Segments (item 20)**
8. The Segments page says in one line: "A segment is a saved filter over your partners, for example everyone tagged 'validators'." A "What is this for?" says: open a segment to see how many partners match right now; a segment does not send anything; announcements go to channels (Everyone, Audiences or Specific channels).
9. The empty state and any other sentence that says a segment can be used to target announcements is removed.
10. The PRD marks §29.3 (segments in send targeting) and §29.4 (segment alerts) as "Not built" and states what a segment does today.

**Test channels (item 6)**
11. On the Channels page each channel has a "Live" or "Test" control in the Live/Test column: a small menu with "Make this a test channel" and "Make this a live channel". Changing it calls `PATCH /api/channels/:id` `env`.
12. Under the Channels title one line says: "A test channel only receives test sends, so you can check a message before it reaches partners. Live and test never mix." A "What is a test channel?" opens in place: how to make one (the control above), that "Send test" in the composer goes only to the Space's test channels, and that a test channel never receives a real send.
13. The composer's "Send test" with no test channel in the Space says "Make one of your channels a test channel first." with a link to Channels (today: "No test channels configured in this space").
14. The setup checklist step "Add a test channel" is renamed "Make a test channel" and still links to Channels.

**Who may change what**
15. Changing a channel's `env` or `partnerId` needs permission to operate a Space the channel is in (Org Owner, Org Admin, Space Admin, Space Operator; ADR 0028). Others get "You do not have access to change this channel." The other fields of that route stay as today (backlog #528).

**Import consistency**
16. The CSV import stores email and phone under the same names the form and list read, so an imported partner's email shows in the list. Existing imported rows (stored as `email`) also show.

**Plain language**
17. No "env", "variant", "ack", "audience id" or "rule field" in the new text. "Space" keeps its one-line meaning where it appears.

## Design

### Data
No migration. Tags stay in `partners.meta.tags`; email in `meta.contactEmail`. A channel's `env` and `partner_id` columns exist.

### Interfaces
- `POST /api/partners` and `PATCH /api/partners/:id`: `tags` becomes `z.array(z.string().trim().min(1).max(40)).max(20)`.
- `GET /api/partners/tags?spaceId=` (new): `{ tags: { tag: string; count: number }[] }`, at most 50, most used first, scoped by `orgId` and `spaceId` (ADR 0017: a repository query with required `orgId`; list is bounded for ADR 0030). Registered before `/:id`.
- `PATCH /api/channels/:channelId`: role check for `env` and `partnerId` (requirement 15), through a service function.
- `routes/import.ts`: writes `contactEmail`; `listedPartner` reads `contactEmail` then `email`.
- Web: `TagsField` component (input with suggestions), `WhatIsThis` component (a line plus a disclosure, used by Partners, Segments and Channels), `LinkChannel` on the partner page, `ChannelEnvControl` on the Channels page. The Partners and Channels pages are already over the file-size ceiling, so the new pieces go in new files and the pages do not grow.
- Messages: composer error text changes in `services/announcement.ts` (`testSendAnnouncement`).

### Release
API and web released together (new route and role check). No worker change, no migration, no new variable.

## Policy check
+------------------------+--------+------------------------------------------------------------------------------------+
| Policy                 | Result | Note                                                                               |
+========================+========+====================================================================================+
| Consistent with        | pass   | §29.3 and §29.4 are marked "Not built" instead of left as if they worked; §7.0,    |
| SAAS_PRD.md (or the    |        | §7.1 and §47.15 text updated in this unit                                          |
| departure is stated)   |        |                                                                                    |
+------------------------+--------+------------------------------------------------------------------------------------+
| Locked stack and       | pass   | A send still targets channels (ADR 0027); roles per ADR 0028; no plan gate (ADR    |
| accepted ADRs not      |        | 0029); the tags read is bounded (ADR 0030)                                         |
| contradicted, or a new |        |                                                                                    |
| ADR                    |        |                                                                                    |
+------------------------+--------+------------------------------------------------------------------------------------+
| CLAUDE.md product      | pass   | Plain wording; test and live stay separate, now with a way to set it; "Space"      |
| rules hold             |        | wording kept                                                                       |
+------------------------+--------+------------------------------------------------------------------------------------+
| Layering               | pass   | New repository query takes `orgId`; the role check is in a service; routes only    |
|                        |        | validate and answer                                                                |
+------------------------+--------+------------------------------------------------------------------------------------+
| Migrations             | n/a    | None                                                                               |
+------------------------+--------+------------------------------------------------------------------------------------+
| Tenant isolation       | pass   | Tags read and link both scoped by `orgId` (and the link checks the partner and     |
|                        |        | channel are the org's)                                                             |
+------------------------+--------+------------------------------------------------------------------------------------+
| Secrets and env vars   | pass   | None involved                                                                      |
+------------------------+--------+------------------------------------------------------------------------------------+
| API contract change:   | pass   | Stated                                                                             |
| released together      |        |                                                                                    |
+------------------------+--------+------------------------------------------------------------------------------------+
| CLAUDE.md, deploy docs | pass   | PRD updated and HTML regenerated; no deploy doc affected                           |
| and the PRD updated    |        |                                                                                    |
+------------------------+--------+------------------------------------------------------------------------------------+
| Decision made or       | no     | Making segments a send target would be one; it is not part of this unit            |
| changed (ADR)          |        |                                                                                    |
+------------------------+--------+------------------------------------------------------------------------------------+

## Flagged concerns
- **This goes beyond "no new setting".** You accepted explaining test channels in place with no new setting. The code shows there is no way to make a channel a test channel in the web app, so an explanation alone would describe something a customer cannot do. Requirement 11 adds the Live or Test control, using the route that already exists. I recommend keeping it. If you prefer not to, I drop requirements 11 to 14 and file the missing control as a backlog issue.
- **Linking a channel to a partner has no screen either.** Without it the Partners explanation would promise channel counts that cannot happen. Requirement 6 adds it, again with the existing route. I recommend keeping it. If you prefer not to, I drop requirement 6 and the "link their channels" sentence, and the Partners page then says only what a partner record holds.
- **A real mismatch in import.** CSV import saves a partner's email as `email`; the list reads `contactEmail`, so imported partners show no email. Requirement 16 fixes this with the smallest change.
- **Segment alerts are unreachable.** The background job that notifies when a partner joins a segment can never run, because no route or screen sets it on. I leave it alone and file a backlog issue; the same for letting a send pick a segment.

## Open questions resolved
1. Test channels: requirements 11 to 14 (with the concern above).
2. Segments: requirements 8, 9, 10; send-by-segment goes to the backlog.
3. Partners: requirement 5 states the purpose as accepted, and requirement 6 makes it true.
4. Tags: requirements 1 to 3.
5. Explanation: a line under each title and "What is this for?" (requirements 5, 8, 12).

## Out of scope
- Letting a send pick a segment; segment alerts; new segment rules.
- Role checks on the other fields of the channel route (backlog #528).
- Changing how test sends are delivered or how credits are charged.

## Owner decisions

Accepted on 2026-12-23 with my recommendations: keep the Live or Test control (requirements 11 to 14) and the "Link a channel" control (requirement 6). Letting a send pick a segment, and segment alerts, go to the backlog.
