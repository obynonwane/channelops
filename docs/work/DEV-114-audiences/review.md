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
| #424 | Telegram invite missed `audiences`; stray `audiences` in `channels.assign`; picker dropped typed text | All fixed |
| #427 | none | 3 nits accepted |
| #428 | form field fixes | Fixed or accepted with reasons |
| #429 | approval could send to nobody | Fixed (recipients re-checked at approval); #430 filed |
| #431 | any member can remind in any Space | Later: #432; worker schema nit accepted |
| #433 | Space race on reminder page; Space dropdown editable; send-to not reset on Space change | Fixed; 5 accepted with reasons |
