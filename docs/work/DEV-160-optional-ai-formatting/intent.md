---
stage: intent
status: accepted
author: Claude (for the owner)
created: 2026-12-23
branch: feat/dev-160-optional-ai-formatting
adr: none
implements: []
external_refs: ["#538", "DEV-160", "SAAS_PRD.md AI formatting"]
---

# Intent: AI formatting is a choice, and the customer's own formatting stays

## Problem
The owner's feedback (observation 5): a customer may want their own format and not want the platform's AI to format the announcement the way the AI wants. They should be able to paste text, format it with the AI if they like, or keep going with the toolbar on the text box and send exactly what they wrote.

What happens today:
- Writing an announcement ends with the "Preview" step. Moving to it always calls `POST /api/announcements/:id/format`, which sends the text to Claude once per platform (Slack, Telegram, Discord, email, WhatsApp and so on) and stores the result as that platform's Preview. There is no way to skip it.
- The AI rewrites the text for each platform's syntax. Its instructions ask for formatting only, but it is a model: it can change wording, bullets or emphasis, and the customer cannot see that before it has happened.
- Each run costs AI credits for the whole batch (given back only when the model formatted nothing). A customer who does not want AI formatting still pays, and cannot send at all when they have no credits or no AI key ("Format the announcement before sending a test/submitting" is required).
- The composer already has a live preview that renders the customer's Markdown per platform without AI, but it is only a preview: what is sent is the AI's version.
- A separate "AI Write" panel (draft for me / improve this) is already optional and button-driven, so it is not the problem.

## Proposed outcome
- Using the AI to format is an explicit choice made by the customer, per announcement. Nothing is rewritten by AI unless they asked for it.
- The default path formats without AI: the text the customer wrote, with the toolbar formatting they applied, is converted to each platform's syntax by fixed rules (the same kind of rules reminders already use), so the result is predictable and free.
- A customer who wants AI help can ask for it, and sees the AI's version next to their own before deciding to use it (the PRD's "Improve" idea), and can go back to their own.
- Sending never depends on AI being available or paid for.

## Affected users and systems
- Users: operators and drafters writing announcements; Space admins and org owners who pay for AI credits.
- Systems: web (announcement composer and its Preview step), api (`announcements` format route and service, `services/formatter.ts`, AI credits), worker (reads stored Previews when sending; reminders already format without AI), `SAAS_PRD.md` sections on "Improve" and AI formatting.
- Governing ADRs: 0017 (layering), 0028 (Space roles), AI credit rules in the pricing ADRs (0020, 0029).

## Constraints
- Plain language: "AI", "variant" and "format" are not shown as jargon; "Preview" and "Improve" wording from the PRD.
- One Preview per platform, not per channel (CLAUDE.md rule) stays.
- Test sends and real sends must work with no AI key and no credits.
- Fixed formatting rules must be tested for each platform the product renders, and must not lose the customer's links, lists, bold and code.
- A schema change would need a migration with UP and DOWN; avoid one if a choice can be made without storing it.
- Keep lint ceilings and the duplicate-code threshold where they are; reuse the reminder formatter rather than copying it.

## Open questions
- [ ] Default: AI off, with an "Improve with AI" button, or AI on with a switch to turn it off? Recommendation: off by default, because the owner's concern is the AI deciding instead of the customer, and because it is free and predictable. Owner: owner.
- [ ] Is the choice per announcement only, or can an org or Space set a default ("always format with AI")? Recommendation: per announcement now, no setting. Owner: owner.
- [ ] Which platforms need the fixed formatter? Reminders cover Slack, Telegram and Discord; announcements also go to email, WhatsApp, Teams, Line, Viber, SMS and more, each with its own syntax. Recommendation: extend the same formatter to every platform the product already formats today, and treat any platform it cannot format as plain text (links as plain URLs). Owner: owner.
- [ ] When the customer uses AI, do they see AI and their own version side by side and pick, or does AI replace the text they wrote? Recommendation: side by side per platform with "Use mine" / "Use the improved version"; the customer's source text is never overwritten. Owner: owner.
- [ ] After Preview, the composer also runs an AI review and a smart-schedule suggestion automatically. Should those also become on request? Recommendation: yes, show them behind a button, since they also use AI and nothing asked for them. Owner: owner.
- [ ] Should a customer be able to edit the text of a platform's Preview by hand after the fixed or AI formatting? Recommendation: not in this unit; they edit the source and the Preview follows. Owner: owner.

## Acceptance
- A customer can write an announcement, preview it and send it without any AI call being made and without AI credits being used.
- The customer's formatting (bold, italic, links, lists, code) reaches each platform in that platform's syntax.
- A customer can ask for the AI's version, compare it with their own and choose which to send; their own text is never changed without their say.
- With no AI key or no credits, writing, previewing, test sending and sending all still work.

## Owner decisions
Accepted on 2026-12-23 with the recommendation on each of the six open questions: AI formatting off by default with an explicit button; the choice is per announcement; the fixed formatter covers every platform formatted today and anything else is plain text; the AI version is shown beside the customer's own and never overwrites it; the automatic AI review and smart-schedule suggestion move behind a button; a Preview is not hand-edited in this unit.
