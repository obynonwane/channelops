---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-22
---

# Spec: Space roles after the owner's restatement (Operators approve and run, Admins keep settings and removal)

Space Admins keep the settings, removal of people, and (with Org Admins) archiving. Operators gain what a Space Admin does day to day, including approving announcements, and may choose to submit an announcement for approval. Drafters are unchanged. A Space can only be archived, never deleted. This replaces the first version of this spec, whose build (Operators changing settings) is partly undone.

## Requirements
1. **Approve:** when a Space names no approvers, a Space Operator, a Space Admin, an Org Admin and the Org Owner may approve or reject its announcements. When approvers are named, only they may (unchanged). Nobody approves their own announcement (unchanged).
2. **Submit for approval, by choice:** when approval is off, an Operator may choose "Submit for approval" instead of sending; the announcement then goes the approval route and is sent when approved. When approval is on, Operators must submit (unchanged). A Drafter can submit only when approval is on (unchanged) and the announcement is sent only once approved (unchanged).
3. **Run the Space:** an Operator may place channels in the Space, add people to it as Viewer, Drafter or Operator (never Space Admin), see requests to join and answer them (never granting Space Admin), and use the other things a Space Admin does day to day that are not listed in requirement 4. A channel already placed in a Space the person does not run cannot be taken over.
4. **Space Admin and above only:** Space settings (name, description, open or closed to joining, email sender), approval settings (on or off, quorum, who approves), a person's role, removing a person, granting the Space Admin role. An Operator who tries is refused in plain words.
5. **Archive:** only an Org Owner or Org Admin archives or unarchives a Space (unchanged). No route or page deletes a Space; the PRD says a Space is archived, never deleted.
6. People who may answer a request to join are told by email, which now includes Operators.
7. The Spaces and Space settings pages show an Operator the sections they may use and, for settings, people's roles and removal, the line "Only a Space Admin can change this." Drafters and Viewers see no controls.
8. `SAAS_PRD.md` section 16.3 (role definitions and matrix) and `SAAS_PRD.html` say exactly this, including "a Space is never deleted, only archived".
9. Tests: every route above by every role (Org Owner, Org Admin, Space Admin, Operator, Drafter, Viewer, member of another Space), and the approve and submit flows by role. Existing tests change only where this spec changes the rule, each in its own commit. Lint ceilings and the copy-paste threshold do not rise.

## Design
`canApproveInSpace`'s default (no named approvers) uses `canOperateSpace` instead of `canManageSpace`. The submit route lets an Operator submit for approval when approval is off (a `submitForApproval` flag in the request, shown as a second button). The guards built for the first spec stay for adding people, join requests, channel placement and the take-over check; the guards that let Operators change details and the email sender (`requireSpaceRunner` on `PATCH /api/spaces/:id` and `/email-sender`) go back to the manager guard. No database change.

### Interfaces
`POST /api/announcements/:id/submit` accepts `forApproval: true` from an Operator when approval is off. New plain refusals (403): "Only a Space Admin can change this." for requirement 4. No new environment variable; api and web released together.

## Policy check
+----------------------------------------------------------------------+--------+--------------------------------------+
| Policy                                                               | Result | Note                                 |
+======================================================================+========+======================================+
| Consistent with SAAS_PRD.md (or the departure is stated)             | pass   | The PRD matrix is changed in this    |
|                                                                      |        | unit (requirement 8).                |
+----------------------------------------------------------------------+--------+--------------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR        | pass   | No ADR governs Space roles.          |
+----------------------------------------------------------------------+--------+--------------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one     | pass   | Plain text; no send path changes its |
| variant per platform)                                                |        | env gate.                            |
+----------------------------------------------------------------------+--------+--------------------------------------+
| Layering: routes HTTP only, services hold logic, repositories hold   | pass   | Rules in `lib/`, guards in           |
| queries                                                              |        | `middleware/`.                       |
+----------------------------------------------------------------------+--------+--------------------------------------+
| Migrations have a working DOWN and replay on an empty database       | pass   | No migration.                        |
+----------------------------------------------------------------------+--------+--------------------------------------+
| Tenant isolation: no query can return another org's rows             | pass   | Reads the caller's own membership.   |
+----------------------------------------------------------------------+--------+--------------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in   | pass   | None.                                |
| .env.example                                                         |        |                                      |
+----------------------------------------------------------------------+--------+--------------------------------------+
| API contract change: api and web released together                   | pass   | Same tag.                            |
+----------------------------------------------------------------------+--------+--------------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit              | pass   | PRD in requirement 8; `CLAUDE.md`    |
|                                                                      |        | names roles only.                    |
+----------------------------------------------------------------------+--------+--------------------------------------+
| Decision made or changed (write the ADR now)                         | no     | A permission change inside the       |
|                                                                      |        | existing six roles.                  |
+----------------------------------------------------------------------+--------+--------------------------------------+

## Flagged concerns
- **Operators approve what Operators send.** With approval on, an Operator's announcement can be approved by another Operator. This weakens approval a little: a second Operator is enough. Admins can name approvers to prevent it.
- **Operators can add Operators**, so the number of people who can approve grows without an Admin's say. An Admin can change roles and remove anyone.
- **Open question for the owner:** whether "settings" should include channel placement (this spec says no, Operators place channels).

## Out of scope
- New roles, per-permission editing, Space deletion, org-level rights, connecting a new platform.
