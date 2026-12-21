---
stage: review
status: closed
plan: ./plan.md
author: Obinna Johnson
created: 2026-12-21
---

# Review: Audiences

The full findings and dispositions of each PR are in its `## /code-review` comment.

| PR | Important findings | Outcome |
|----|--------------------|---------|
| #412, #422 | merged earlier; findings in their PR comments | n/a here |
| #424 | Telegram invite missed `audiences`; stray `audiences` in `channels.assign`; picker dropped typed text | All fixed |
| #427 | none | 3 nits accepted |
| #428 | WhatsApp form sent the wrong fields | Fixed or accepted with reasons |
| #429 | approval could send to nobody | Fixed (recipients re-checked at approval); #430 filed |
| #431 | any member can remind in any Space | Later: #432; worker schema nit accepted |
| #436 | docs only; 8 nits: section 29 pointer, migration names, error text, known gaps, owner confirmation fixed; ADR status kept Accepted (the skill flips it at plan approval) | Fixed or accepted |
| #433 | Space race on reminder page; Space dropdown editable; send-to not reset on Space change | Fixed; 5 accepted (rare failed delivery, retry on format, link role gating, empty-state wording, untagged channel cannot occur) |
