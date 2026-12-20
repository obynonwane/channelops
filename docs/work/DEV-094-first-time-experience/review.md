---
stage: review
status: closed
plan: ./plan.md
author: Obinna Johnson
created: 2026-12-20
---

# Review: First-time experience

One section per pull request. Each `/code-review high` result and its dispositions are recorded as a `## /code-review`
comment on the PR; the tables here summarise them.

## PR #372: hide Spaces, optional Partners and Segments, centred pages
7 findings: 1 fixed (the Settings Spaces card linked to the wrong page), 6 accepted with reasons (repeat status calls
from two sidebars, first-load flicker, hidden-in-nav scope by design, Settings width by design, banner shift, test
and disconnected channels count by design).

## PR #373: say a channel is needed before the first send
9 findings: 6 fixed (stale responses in the checklist and compose, `complete` mixed scopes, notice wording when
channels exist elsewhere, notice for non-admins, comment and 403 wording), 1 filed as #374 (raw error text from the
format route, pre-existing), 2 accepted (orphan drafts on retry, a GET that repairs one-space assignments).

## PR #375: channels go into the space you are working in
10 findings: 8 fixed (placement limited to imported channels, access check on assign, unplaced list limited to admins,
callbacks survive a failed home-space step, atomic meta merge, picker space, comment, archived space on install), 1 accepted
(assignedBy is the space creator), 1 partly accepted (Discord sync placement is covered by the service test, not a
Discord API mock).

## PR #377: PRD sections 7 to 7.0.3
Documentation only; see the PR comment.
