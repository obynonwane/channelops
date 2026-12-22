---
stage: intent
status: accepted
author: Obinna Johnson
created: 2026-12-22
branch: feat/dev-142-operator-rights
adr: none
implements: []
external_refs: ["#472", "DEV-142", "SAAS_PRD.md section 16.3"]
---

# Intent: Space Operators get Space Admin rights, except approving and removing people

## Problem
A Space Operator can send, schedule, test and reply, but cannot do the other day-to-day work a Space Admin does in the same Space: add channels to it, change its details and email sender, open it to join, set up monitoring, or handle requests to join. A team lead who runs a Space should not need the Admin role, with its power over people and approvals, to do that work. The owner feels it every time an Operator has to ask an Admin for something routine.

## Proposed outcome
- In their own Space, an Operator can do everything a Space Admin can, except the three things below.
- An Operator cannot **approve** (an announcement, or their own or anyone's send held for approval).
- An Operator cannot **delete or archive** the Space.
- An Operator cannot **delete or remove a person** from the Space.
- Space Admins, Org Admins and the Org Owner keep every right they have today. Drafters and Viewers are unchanged.
- The PRD's roles table says this in plain words, and the Spaces and Space settings pages show an Operator the controls they may use and hide the ones they may not.

## Affected users and systems
- Users: Space Operators (gain rights), Space Admins and the Org Owner (their Spaces get more people who can change settings), the owner who decides the policy.
- Systems: api (`lib/space-access.ts` `canManageSpace`, `canApproveInSpace`, routes `spaces.ts`, `channels.ts`, `space-join-requests.ts`, `team.ts`), web (Spaces page, Space settings, channel placement), tests for each role, `SAAS_PRD.md` section 16.3 and its matrix (and `SAAS_PRD.html`).
- Governing ADRs: 0017 (repositories own queries and tenant scope), 0020 and 0029 (no feature held back by plan; seats only). No ADR forbids this, but it changes a rule the PRD states, so the spec says whether an ADR is needed.

## Constraints
- Six flat roles stay (CLAUDE.md). This changes what one of them may do, not how many there are.
- The self-approval rule stays: nobody approves their own announcement.
- Plain-language UI: no new jargon; a control an Operator may not use is hidden or says why.
- Every change to a permission has a test for each of the six roles.
- No migration is expected; if one is needed it has a DOWN.

## Open questions
- [ ] Approval rules: may an Operator turn approval mode on or off and choose the approvers? Recommendation: no, treated as part of "approve", otherwise an Operator could switch approval off for their own sends. Owner: owner.
- [ ] Join requests: may an Operator answer a request to join (and give the person a role)? Recommendation: yes for Viewer, Drafter or Operator, never Admin. Owner: owner.
- [ ] Adding people to the Space: may an Operator add a person and set their role? Recommendation: yes to add at Viewer, Drafter or Operator; no to change or lower an existing person's role, and no to give anyone Admin. Owner: owner.
- [ ] Open or close the Space to joining: Recommendation: yes. Owner: owner.
- [ ] Space details and the email sender: Recommendation: yes. Owner: owner.

## Acceptance
- An Operator can do what a Space Admin can, except approve, delete or archive the Space, and delete or remove a person, shown by tests for each role.
- The PRD matrix matches the behaviour, and the Space pages show an Operator only what they may use.

## Amendment 2026-12-22 (replaces the outcome above)
The owner restated the rule after the first spec was built. The rule now is:
- **Operator:** everything a Space Admin can do, including approving announcements, except **Space settings** (details, open or closed to joining, email sender, who must approve and how, people's roles), **removing people** and **archiving** the Space. An Operator may submit an announcement for approval if they wish, or send without approval, unless a Space Admin has switched approval on for the Space, in which case Operators submit like everyone else.
- **Drafter:** writes drafts and submits them for approval; an announcement is sent only once it has been approved. A Drafter cannot approve, archive, remove people or change settings.
- **Archiving and deleting a Space:** a Space is never deleted, only archived, and only by an Org Owner or Org Admin as today.
- Viewers are unchanged.

What this means against today: Operators gain approving, placing channels, adding people and answering join requests, and may choose to submit for approval. Everything else an Operator is refused today stays refused. Drafters stay as they are. The first spec (Operators changing settings) is superseded; its api build is reworked.

Open questions raised by the amendment (recommendations in the spec): may Operators approve their own sends (no, the self-approval rule stays); who approves by default when no approvers are named (Space Admins and Operators); may a Drafter submit when approval is off (no, as today).
