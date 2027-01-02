---
stage: plan
status: done
spec: ./spec.md
intent: ./intent.md
author: Claude (for the owner)
created: 2027-01-02
branch: feat/dev-195-sako-landing-redesign
---

# Plan: Redesign the Sako landing page

Replace the long landing page with six small, calm sections in the accepted Sako direction, delete the timed demo
scenes and their unused code, and update the docs that describe the page. One PR, because the page, its test and the
docs only make sense together.

## Execution detail

### Files that change
- `web/src/components/landing/Hero.tsx`, `HowItWorks.tsx`, `ProductView.tsx`, `Platforms.tsx`, `PricingPointer.tsx`, `Faq.tsx`, `ClosingBand.tsx` (new): one section each, under 100 lines.
- `web/src/components/landing/landing.css` (new): the page's few styles, built from the variables in `globals.css`, with the dot animation and its reduced-motion rule.
- `web/src/app/page.tsx` (modified): a short page that lists the sections; the old scenes are deleted.
- `web/src/components/MegaNav.tsx` (modified): calmer look; "Interactive demo" entries and their `/#demo` links removed.
- `web/src/__tests__/landing-page.test.tsx` (new): spec requirement 15.
- `web/package.json` (modified): lint ceiling lowered to the measured count.
- `CLAUDE.md`, `SAAS_PRD.md`, `SAAS_PRD.html` (modified): landing section and 46.5.

### Order of work
1. Build the seven section components and `landing.css`. Verify: `npm run typecheck`.
2. Rewrite `page.tsx` to use them; delete the old scenes and their helpers. Verify: `npm run typecheck`, `npm run lint` (warnings drop).
3. Update `MegaNav` (look, remove demo links). Verify: `rg "#demo" web/src` finds nothing.
4. Write `landing-page.test.tsx` (section order, one call to action, five markers, no currency figure, dot rule under reduced motion). Verify: `npm test`.
5. Lower the lint ceiling to the measured count; run `format:check` and `duplicates` (lower its threshold if copies dropped). Verify: both exit 0.
6. Browser walk at 1440 px and 375 px with reduced motion on and off, and compare with the direction board. Verify: screenshots; no horizontal scroll.
7. Update `CLAUDE.md` and the PRD (`python3 build_prd_html.py`). Verify: the files name the new sections.

### Pull requests
One PR: `feat/dev-195-sako-landing-redesign`. Gate: web checks green, `/code-review` recorded, the owner's eye on the browser walk.

### Risks and mitigations
- The old page is 3,300 lines; deleting it may drop a link other pages use -> `rg` for `/#demo`, `#replies`, `#confirmations`, `#api-health`, `#platforms` before deleting; `docs/page.tsx` has its own `#platforms` anchor, which stays.
- The redesign may still not feel like the direction -> build from the board's hero mock, and show the browser walk to the owner before merge.
- Lint ceiling must not rise -> it can only fall; measured after step 2.

### Proof
- Tests: `landing-page.test.tsx` proves requirements 1, 2, 4, 6 and 9; the existing `brand-colours.test.ts` proves no old colours.
- Manual: browser walk as in step 6.

## Deviations log
- 2027-01-02: `StatusDot` gained an `onDark` prop so markers read on the Ink strip. Landing CSS sets `overflow-x: clip` on the page root: the mobile menu drawer in `MegaNav` made the page 684 px wide on a 371 px screen (found in the browser walk). The duplicates threshold drops from 7.4 to 5.5 and the lint ceiling from 203 to 193 (measured 193 and 5.45%). MegaNav's look needed no change: it already matched (Paper, hairline, ink button); only its demo links were retargeted to `/#how-it-works`.
- 2027-01-02 (review): the delivered marker is white on the Ink strip; the phone media rule keeps the section top padding; the features/api link points at /#how-it-works; new colours are variables in globals.css; the guard reads every landing file; the hero label is a paragraph, not an h3; PRD and CLAUDE.md text fixed.
- 2027-01-02: hero badge reads "Partner communication platform" (owner's choice), in Hero, CLAUDE.md and PRD 46.5.
- 2027-01-02: at the owner's request the hero strip and the platforms row show the real platform marks (Slack, Telegram, Discord, Mattermost, LINE, Microsoft Teams, WhatsApp, Email) in white tiles, in that order; this relaxes the direction's 'no rainbow platform logos' for these two places only. Mark paths for Telegram, Discord, Mattermost, LINE and WhatsApp are from the CC0 Simple Icons set; Slack and Teams reuse the marks already in MegaNav; Email uses lucide.
- 2027-01-02: at the owner's request the hero strip's eight status chips became a globe with all twelve platform marks (adds Google Chat, Viber, Rocket.Chat and SMS) orbiting it on three tilted rings, with a slow pulse and turning meridians (CSS only, marks kept upright, no timers, no client JavaScript). The orbit replaces the out-and-back dot as the page's one animation and stops under `prefers-reduced-motion`; the status markers stay in the product view. Spec requirements 2 and 9 now read 'the globe orbit' where they say 'the hero dot'.
- 2027-01-02: the Platforms row now shows a mark for all twelve platforms (Google Chat, Viber, Rocket.Chat, SMS added; Simple Icons CC0 paths, SMS uses lucide), so the grey plain-name list is gone. The 'one animation' is now three CSS loops that belong to the globe (ring turn, meridians, pulse), all stopped under reduced motion.
- 2027-01-02: at the owner's request 'Your message' became a small editor that types the message, presses Send and sends it out to the orbiting marks, each lighting up with a delivered dot (one 12-second CSS loop; no JavaScript, no timers). This replaces the spec's 'no demo scenes' for the hero only; everything stops under `prefers-reduced-motion` and the full text is shown then.
