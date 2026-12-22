---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-22
---

# Spec: Space Operators get Space Admin rights, except approving and removing people

In their own Space, a Space Operator can now do what a Space Admin does, except four things: approve, change approval rules, remove a person or change a person's role, and archive or delete the Space. Operators can add people (never as Admin), answer requests to join (never granting Admin), change the Space's details and open or close it to joining, change its email sender, place channels in it, and set up monitoring. Space Admins, Org Admins and the Org Owner keep every right they have. Drafters and Viewers are unchanged.

## Requirements
1. A new rule, "may run this Space", is true for the Org Owner, an Org Admin, a Space Admin of that Space and a Space Operator of that Space. It is false for a Drafter, a Viewer, and a person of another Space. The existing "may manage this Space" rule stays and means the Org Owner, an Org Admin and a Space Admin of that Space.
2. These now use "may run this Space": changing a Space's name, description and open-to-join switch (`PATCH /api/spaces/:id`); changing its email sender (`PATCH /api/spaces/:id/email-sender`); listing its members (`GET /api/spaces/:id/members` with the manager list); placing and assigning channels in it (the channel routes that use `canManageSpace`); connecting a channel to it (`connectors/telegram.ts`, `connectors/home-space.ts`); and the monitoring settings that use `canManageSpace` today.
3. An Operator can add a person to the Space (`POST /api/spaces/:id/members`) with the role Viewer, Drafter or Operator, and is refused with a plain message when asking for Space Admin. A Space Admin and above can still choose any role.
4. An Operator can see the requests to join their Space and approve or decline them (`space-join-requests`), giving the person Viewer, Drafter or Operator, never Space Admin. Approving a request is a decision about people, not an announcement approval.
5. These stay for "may manage this Space" only: changing a member's role (`PATCH /api/spaces/:id/members/:userId`), removing a member (`DELETE /api/spaces/:id/members/:userId`), the approval settings (`PATCH /api/spaces/:id/approval-settings`) and `approvalMode` through `PATCH /api/spaces/:id` (an Operator who sends it is refused, and the rest of the change is not applied), approving or rejecting an announcement (`canApproveInSpace`, unchanged), and archiving or unarchiving (Org Admin and above, unchanged). Nobody can delete a Space today; that does not change.
6. Anyone may still leave a Space.
7. The Spaces page shows the Settings link to an Operator of that Space, and the Space settings page shows an Operator the sections they may use and, for the ones they may not (people's roles and removal, approval rules), a plain line: "Only a Space Admin can change this." The page hides no control an Operator may use.
8. `SAAS_PRD.md` section 16.3 (the role definitions and the matrix) says exactly this; `SAAS_PRD.html` is regenerated.
9. Tests: for each endpoint named above, one case per role (Org Owner, Org Admin, Space Admin, Operator, Drafter, Viewer, member of another Space). No existing test is loosened; a test that pinned "Operator is refused" for a now-allowed action changes in its own commit.
10. Lint ceilings and the copy-paste threshold do not rise.

## Design
`lib/space-access.ts` gets `canRunSpace` next to `canManageSpace`, built on the same `getSpaceMember` lookup. `middleware/space-access.ts` gets `requireSpaceRunner(message)` next to `requireSpaceManager`. Each route in requirement 2 to 4 switches its guard; requirement 5 routes keep theirs. `PATCH /api/spaces/:id` keeps `requireSpaceUpdateAccess` for status and uses the runner guard otherwise, then refuses `approvalMode` unless the caller may manage the Space. The member-add and join-request routes check the requested role: an Operator asking for `space_admin` gets 403 "Only a Space Admin can make someone a Space Admin." No database change.

The web pages read the caller's role in the Space (already in the directory data as `myRole`) and show or hide sections with one helper, `canRunSpace(orgRole, myRole)`, kept in `web/src/lib/space-permissions.ts` beside `canCreateSpace`.

### Interfaces
Same routes and bodies. New refusals (403, plain English): the two above and "Only a Space Admin can change who is in this Space or how approval works." for requirement 5 when an Operator tries. No new environment variable. api and web released together.

## Policy check
| Policy | Result | Note |
|--------|--------|------|
| Consistent with SAAS_PRD.md (or the departure is stated) | pass | The PRD matrix is changed in this unit (requirement 8). |
| Locked stack and accepted ADRs not contradicted, or a new ADR | pass | No ADR governs the Space roles; the six flat roles stay. |
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant per platform) | pass | Refusal and settings text is plain. |
| Layering: routes HTTP only, services hold logic, repositories hold queries | pass | The rule is in `lib/`, guards in `middleware/`. |
| Migrations have a working DOWN and replay on an empty database | pass | No migration. |
| Tenant isolation: no query can return another org's rows | pass | The new rule reads the caller's own membership of that Space. |
| Secrets stay out of code, logs, images, telemetry; new env vars in .env.example | pass | None. |
| API contract change: api and web released together | pass | Same tag. |
| CLAUDE.md, deploy docs and the PRD updated in this unit | pass | PRD in requirement 8. `CLAUDE.md` lists the roles only by name, unchanged. |
| Decision made or changed (write the ADR now) | no | A permission change inside the existing role model. |

## Flagged concerns
- **"Approve" and join requests.** The intent's recommendation, accepted by the owner, lets an Operator answer join requests (never granting Admin). The owner later wrote that an Operator "should not be able to approve". This spec reads that as announcements, as the PRD uses the word. If the owner meant join requests too, requirement 4 is dropped and Operators would only see them.
- **Operators can add Operators.** An Operator can add people as Operators, so the number of people who can change settings grows without an Admin's say. The owner accepts this by choosing the rule; an Admin can still change or remove anyone.
- **Open-to-join switch.** An Operator can open the Space to everyone in the company, which lets anyone read it as a Viewer. An Admin can close it again.

## Open questions resolved
Taken from the intent, as the owner accepted (recommendations): approval rules no; join requests yes (never Admin); adding people yes (Viewer, Drafter or Operator, never changing roles); open or close yes; details and email sender yes.

## Out of scope
- New roles, or a per-permission role editor.
- Org-wide rights, branding, billing, connecting a new platform at the organisation level.
- Deleting a Space (nobody can today).
