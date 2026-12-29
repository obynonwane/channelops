---
stage: spec
status: accepted
intent: ./intent.md
author: Claude (for the owner)
created: 2026-12-23
---

# Spec: AI formatting is a choice, and the customer's own formatting stays

Going to Preview no longer calls the AI. Each platform's Preview is made from the customer's own text by fixed rules, so it is free, always the same, and works with no AI key and no credits. A customer who wants the AI's version presses "Improve ✦", sees it next to their own for each platform, and chooses; their text is never changed unless they choose. The automatic AI review and send-time suggestion also move behind a button.

## Requirements
1. `POST /api/announcements/:id/format` builds one Preview per platform from the announcement's source with fixed rules. It makes no AI call, uses no credits and succeeds when `ANTHROPIC_API_KEY` is not set. It still only works on a draft and still needs at least one channel to send to.
2. The fixed rules cover every platform in `Platform` and turn the customer's Markdown (bold, italic, strikethrough, links, bullet and numbered lists, headings, inline code, code blocks) into that platform's own syntax:
   - Slack: mrkdwn; Telegram: HTML with `&`, `<`, `>` escaped; Discord, Teams, Mattermost, Rocket.Chat: Markdown; Google Chat: its own bold/italic/strike/code and `<url|label>` links; WhatsApp: its own bold/italic/strike/monospace, links as `label (url)`.
   - Email, SMS, Line and Viber: plain text, markers removed, links as `label (url)`, headings in capitals, bullets as `-`.
3. Fixed formatting never loses text: a link keeps its address, a list keeps its items, code is not reformatted, and text with no formatting comes out unchanged except for the escaping the platform requires.
4. `POST /api/announcements/:id/improve` (new, draft only) asks the AI for an improved version for each Preview platform and returns `{ platforms: [{ platform, text }] }`. It saves nothing. It costs one `compose` AI price for the batch, given back when the AI returned nothing, exactly as the format step costs today. With no credits it answers 402 with the existing credits message; with no AI key it answers 400 "AI is not set up for this workspace yet. You can send your message as it is."
5. `PUT /api/announcements/:id/variants/:platform` (new, draft only) replaces that platform's Preview text with `{ text }` (Zod: string, 1 to 20,000 characters). It answers 404 when the announcement has no Preview for that platform. This is how the customer's choice of the improved version is saved.
6. The Preview step shows the customer's version for each platform straight away. A button "Improve ✦" (help text: "Uses AI. You choose whether to use the result.") calls `improve`. Then, for the platform being viewed, the improved version appears beside the customer's own with two buttons, "Use my version" and "Use the improved version". Nothing is saved until one is chosen; "Use my version" is the default.
7. Going back to Compose and returning to Preview rebuilds every Preview from the source with the fixed rules. A chosen improved version is replaced; the Preview step says so next to the Improve button ("If you change the message and come back, Improve again.").
8. Entering Preview no longer starts the AI review and the send-time suggestion. A button "Check my message" runs both and shows the existing suggestions panel. Each uses the credits it uses today.
9. Writing, previewing, test sending, scheduling and sending an announcement work with no AI key and no credits. No code path on those steps constructs an AI client unless the customer pressed "Improve ✦" or "Check my message".
10. The `/format` route and the Preview rows keep their shape (`variants` rows with `payload.title` and `payload.text`), so the worker, test send, submit and the one-Preview-per-platform rule are unchanged. No migration.
11. Tests: each platform's fixed output for each kind of formatting; escaping; no text lost; `format` with no AI key and with the AI client mocked to throw (asserting it was never called); `improve` credits charged and refunded, 402 and no-key answers, nothing saved; `PUT` saves, 404 for an unknown platform, refused when not a draft; the web Preview step with and without an improved version.
12. `SAAS_PRD.md` (the "Improve ✦" section, the AI quota error line that offers "send without AI formatting", and the AI formatting rows of the pricing and subprocessor tables) says what the product now does, and the HTML is regenerated.
13. The lint ceilings and duplicate-code thresholds do not rise. The new Preview-step parts are separate components so the 1,000-line composer does not gain warnings.

## Design
Fixed formatting is a pure function in the api: `formatFixed(source, platform, title)` returns the same `{ title, text }` payload the AI path returns. `formatAnnouncement` (service) calls it for each platform from `platformsToPreview` and upserts the Previews with the existing `upsertVariant`. The AI formatter (`formatForPlatforms` with a payer, credits, refund) stays and is called only by a new `improveAnnouncement` service function, which does not write. A small `setPreviewText` service function checks the announcement is a draft and has that platform's Preview, then updates it.

The worker converter used for reminders (`worker/src/lib/reminder-format.ts`) handles Slack, Telegram and Discord. The api needs the other platforms too and apps are self-contained (no imports across apps), so the api gets its own converter built on the same approach with a style per platform; it is not copied byte for byte.

Web: the Preview step gets `ImprovePanel` (button, the two versions, the two choices) and the suggestions panel moves behind a "Check my message" button. State for the two versions per platform lives in the panel. The composer calls `format`, loads Previews as today, and no longer fires the review and smart-schedule requests.

### Data
No schema change. `variants.payload` (`{ title, text }`) is unchanged. Nothing is stored about whether a Preview came from fixed rules or the AI.

### Interfaces
- `POST /api/announcements/:id/format`: same request and response (`{ platforms }`), no AI.
- `POST /api/announcements/:id/improve`: no body; returns `{ platforms: [{ platform, text }] }`; errors 400 (not a draft, no channel, no AI key), 402 (credits), 404.
- `PUT /api/announcements/:id/variants/:platform`: body `{ text }`; returns `{ ok: true }`; errors 400 (not a draft), 404.
- Wording: "Improve ✦", "Use my version", "Use the improved version", "Check my message". No "variant", "AI formatter" or "format" shown as jargon.
- Env vars: none new. Release: api and web together (the web calls two new routes and the format route changes meaning); no migration.
- PRD: the sections named in requirement 12.

## Policy check
+----------------+--------+--------------------------------------------------------------------------------------------+
| Policy         | Result | Note                                                                                       |
+================+========+============================================================================================+
| Consistent     | pass   | The PRD already calls "Improve ✦" an optional assist with side-by-side original and        |
| with           |        | suggestion and says AI is "never a blocker". This makes the code match it; other PRD lines |
| SAAS_PRD.md    |        | that say formatting is automatic AI are updated.                                           |
| (or the        |        |                                                                                            |
| departure is   |        |                                                                                            |
| stated)        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Locked stack   | pass   | The AI layer stays `@anthropic-ai/sdk` with `aiModel(tier)`; no new dependency.            |
| and accepted   |        |                                                                                            |
| ADRs not       |        |                                                                                            |
| contradicted,  |        |                                                                                            |
| or a new ADR   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md      | pass   | One Preview per platform, fanned out to that platform's channels. The `env` gate in the    |
| product rules  |        | sender path is untouched.                                                                  |
| hold (plain    |        |                                                                                            |
| language, env  |        |                                                                                            |
| gate, UTC, one |        |                                                                                            |
| variant per    |        |                                                                                            |
| platform)      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Layering:      | pass   | Routes call `formatAnnouncement`, `improveAnnouncement`, `setPreviewText`; the converter   |
| routes HTTP    |        | is a pure service-layer function; Preview writes use the existing repository.              |
| only, services |        |                                                                                            |
| logic,         |        |                                                                                            |
| repositories   |        |                                                                                            |
| queries        |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Migrations     | n/a    | No migration.                                                                              |
| have a working |        |                                                                                            |
| DOWN and       |        |                                                                                            |
| replay on an   |        |                                                                                            |
| empty database |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Tenant         | pass   | Every new service call starts from `getAnnouncement(db, id, orgId)`.                       |
| isolation: no  |        |                                                                                            |
| query can      |        |                                                                                            |
| return another |        |                                                                                            |
| org's rows     |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Secrets stay   | pass   | No new variables; the improved text is returned to the caller only and not logged.         |
| out of code,   |        |                                                                                            |
| logs, images,  |        |                                                                                            |
| telemetry; new |        |                                                                                            |
| env vars in    |        |                                                                                            |
| .env.example   |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| API contract   | pass   | Two new routes and a changed meaning for `/format`; release api and web together.          |
| change: api    |        |                                                                                            |
| and web        |        |                                                                                            |
| released       |        |                                                                                            |
| together       |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| CLAUDE.md,     | pass   | PRD updated; `CLAUDE.md` says nothing about when AI formats.                               |
| deploy docs    |        |                                                                                            |
| and the PRD    |        |                                                                                            |
| updated in     |        |                                                                                            |
| this unit      |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+
| Decision made  | no     | Choosing AI formatting as opt-in changes a product default, not the architecture. AI       |
| or changed     |        | credit prices are unchanged (ADR 0020 and 0029 untouched).                                 |
| (write the ADR |        |                                                                                            |
| now)           |        |                                                                                            |
+----------------+--------+--------------------------------------------------------------------------------------------+

## Flagged concerns
- **A customer used to the automatic AI polish will stop getting it.** That is the owner's request. Mitigation: the "Improve ✦" button is on the Preview step and says what it does. The owner can still turn the default back later by changing one call.
- **Two converters.** The api and the worker each keep a Markdown converter because apps do not share code. They can drift. Mitigation: the api tests list expected output per platform, and the worker keeps its own tests.
- **Role check.** `format` and `improve` follow the existing route's rule (any member who can reach the announcement). `improve` spends credits. Issue #528 covers role checks on routes like this and is separate.
- **Existing Previews.** Announcements already previewed with the AI keep their stored Preview text until they are previewed again.
- **Plain-text platforms.** SMS, Line, Viber and email lose bold and italic markers by design (they cannot show them); the live preview in the composer already shows this.

## Open questions resolved
- Default AI off or on? -> Off; "Improve ✦" is explicit.
- Per announcement or a Space or org setting? -> Per announcement, no setting.
- Which platforms get the fixed formatter? -> Every platform the product formats today; platforms without rich text get plain text.
- Side by side or replace? -> Side by side per platform, the customer's text is never overwritten.
- Automatic AI review and send-time suggestion? -> Behind "Check my message".
- Edit a Preview by hand? -> No; edit the source.

## Out of scope
- An org or Space default for AI formatting.
- AI formatting of reminders (they use fixed rules already).
- Editing a Preview's text by hand, and the multi-language translation route (`lang-variants`), which is its own AI feature.
- The "AI Write" drafting panel in the composer, which is already optional.
- Role checks on other routes (#528).

## Owner decisions
Accepted on 2026-12-23 as written: fixed formatting by default for every platform, "Improve ✦" side by side with the customer's text never overwritten, "Check my message" for the AI review and send-time suggestion, no migration, no ADR.
