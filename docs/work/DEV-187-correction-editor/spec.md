---
stage: spec
status: accepted
intent: ./intent.md
author: claude
created: 2027-01-01
---

# Spec: Send a correction with the composer's editor, formatted for each platform

The "Send a correction" dialog opens with the same editor as a new announcement, filled with the text that was sent, so an
operator can add links and formatting. The corrected text is turned into each platform's own format by fixed rules (no AI, no
credits), and a Discord edit changes the embed the announcement was sent in. Before sending, the operator sees which channels
are edited in place and which get a new message.

## Requirements
1. The dialog shows `MessageEditor` (toolbar, links, character counts for the platforms the announcement went to) filled with
   the announcement's source, in place of the plain text box. The send button stays disabled while the text is empty or
   unchanged from the original.
2. Below the editor the dialog lists the platforms the announcement was delivered to, each marked "Edited in place" or
   "New message", following the chosen method (requirement 3) and the table in Design. A platform the message failed on is not
   listed.
3. The method choices read in plain words and keep their stored values: `both` "Edit the message, or send a new one where it
   cannot be edited" (default), `edit` "Only edit the message", `follow_up` "Only send a new message".
4. The worker turns the editor's markup into each platform's format with fixed rules (no AI call, no credits, never blocked by
   a missing key or balance):
   - Slack: `**b**` to `*b*`, `*i*` to `_i_`, `~~s~~` to `~s~`, `[label](url)` to `<url|label>`, `- ` to `•`, `#` headings to
     bold, code spans and fences kept, and `&`, `<`, `>` escaped.
   - Telegram: the same to `<b>`, `<i>`, `<s>`, `<code>`, `<pre>`, `<a href>`, `<blockquote>`, escaped, then through the existing
     `sanitizeTelegramHtml`.
   - Discord: Markdown as written, with the editor's `- ` lists and `>` quotes kept.
   - Any other platform receives the text as typed, exactly as today.
5. A Slack edit updates the message text and keeps its Confirm button (`confirmBlocks` is built from the converted text). A
   Telegram edit keeps the heading and the button (`buttonAfterCorrection`). No "Corrected" note is added to any message.
6. A Discord edit reads the delivered message, keeps its embed's title and colour, replaces the embed's description with the
   converted text, and sends the result as an edit. The message's Confirm button, attachments and ✅ reaction are not touched.
   A forum or media post is edited through its first message as today. The edit no longer sets the plain `content` field.
7. A new message ("CORRECTION: ...") is sent only to a channel that cannot be edited, when the method is `follow_up`, when
   there is no stored message id, or when an edit fails half way. It uses the same converter for its platform, and on Discord
   it is an embed titled "Correction".
8. `POST /api/announcements/:id/correct` is unchanged in shape. `correctedSource` is the editor's markup.
9. A correction over a platform's length limit is refused at send time with a plain message naming the platform, as a new
   announcement is. Existing limits are reused, not redefined.
10. Tests: the converters (each rule, escaping, nesting, unmatched markers left as text), each sender's edit call (Slack
    update body, Telegram edit text, Discord GET then PATCH with `embeds` and no `content`), the `both` outcome per platform, and a
    web test that the dialog pre-fills, shows the preview rows and disables send when unchanged.

## Design
**Where the rules live.** `worker/src/lib/correction-format.ts` exports `toSlack`, `toTelegram`, `toDiscord` (plain functions,
no I/O). They are small on purpose: the editor only produces the markup listed in requirement 4, so a parser of that subset
is enough, and a change to the AI formatter is not involved. The api does not format; it stores what the operator typed, as
it does today.

**What happens per channel** (existing `correctChannel`, unchanged except for the text passed in and the Discord call):

+-------------------+----------------------------------+-----------------------------+-------------------------------+
| Platform          | Method `both` or `edit`          | Method `follow_up`          | Preview label (both / edit)   |
+===================+==================================+=============================+===============================+
| Slack             | `chat.update`, button kept       | new message                 | Edited in place               |
+-------------------+----------------------------------+-----------------------------+-------------------------------+
| Telegram          | edit, heading and button kept    | new message                 | Edited in place               |
+-------------------+----------------------------------+-----------------------------+-------------------------------+
| Discord           | GET, then PATCH `embeds`         | new embed                   | Edited in place               |
+-------------------+----------------------------------+-----------------------------+-------------------------------+
| Teams, Google     | edit, text as typed              | new message                 | Edited in place               |
| Chat, Mattermost, |                                  |                             |                               |
| Rocket.Chat       |                                  |                             |                               |
+-------------------+----------------------------------+-----------------------------+-------------------------------+
| WhatsApp, SMS,    | new message                      | new message                 | New message                   |
| Line, Viber,      |                                  |                             |                               |
| email             |                                  |                             |                               |
+-------------------+----------------------------------+-----------------------------+-------------------------------+

With `edit` only, a platform that cannot be edited is skipped, and the preview says "Not sent" for it; today the worker sends
it a new message anyway, which is a bug this unit fixes (requirement 7).

**A correction to the intent's finding.** The intent said `both` sends an edit and a "CORRECTION:" message on Slack, Telegram
and Discord. Reading `correction.ts` again, a successful edit returns before the follow-up, so that does not happen. What the
operator saw on Discord was the edit writing text above the unchanged embed. The open question about follow-ups is therefore
already the behaviour; this spec only makes it explicit in the preview and the wording.

**Preview.** The web page already loads the delivery rows (`announcementsApi.delivery`), each with the channel's platform and
status. The dialog groups the `sent` rows by platform and applies the table above in the browser. No new route is added. The
one case the browser cannot know is a Telegram message whose heading had per-partner variables (it cannot be rebuilt and gets a
new message); the preview shows "Edited in place" and the run log records the fallback. That is accepted for a rare case.

**Dialog.** `MessageEditor` is reused as is (props `source`, `setSource`, `platforms`, `rows`, `label`). The dialog gets a wider
panel and a scrolling body so the editor and preview fit a laptop screen.

### Data
No table or column changes, so no migration. `correction_log.corrected_source` keeps the editor's markup. Times stay UTC.

### Interfaces
- Routes: none added or changed.
- Web: the correction dialog in `web/src/app/(app)/announcements/[id]/page.tsx` (split into a component, as the file is near
  the length limits), wording in requirements 2 and 3, and "Correction sent. Channels will be updated shortly."
- Worker: `correction.ts` passes converted text to `editMessage` and `sendFollowUp`; `editDiscordMessage` takes the new text,
  reads the message, and sends an `embeds` patch.
- Env: none.

### Role and route matrix
No route changes. `POST /api/announcements/:id/correct` keeps its Operator requirement and its 404 for an unseen Space, and stays
in `announcement-routes-unseen-space.test.ts`.

## Policy check
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Policy                                                                      | Result | Note                          |
+=============================================================================+========+===============================+
| Consistent with SAAS_PRD.md (or the departure is stated)                    | pass   | PRD 8.9 already says the      |
|                                                                             |        | composer opens pre-loaded;    |
|                                                                             |        | wording and table updated     |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Locked stack and accepted ADRs not contradicted, or a new ADR               | pass   | No new dependency             |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| CLAUDE.md product rules hold (plain language, env gate, UTC, one variant    | pass   | Correction goes only to the   |
| per platform)                                                               |        | channels already delivered to |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Layering: routes HTTP only, services logic, repositories queries            | pass   | Converters are worker lib     |
|                                                                             |        | functions                     |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Migrations have a working DOWN and replay on an empty database              | n/a    | No schema change              |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Tenant isolation: no query can return another org's rows                    | n/a    | No new query                  |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Access: a role-by-route table names the role every changing route needs     | n/a    | No route changes              |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Secrets stay out of code, logs, images, telemetry; new env vars in          | pass   | Bot tokens stay encrypted;    |
| .env.example                                                                |        | message text is not logged    |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| API contract change: api and web released together                          | n/a    | Contract unchanged            |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| CLAUDE.md, deploy docs and the PRD updated in this unit                     | pass   | PRD 8.9 and its HTML          |
+-----------------------------------------------------------------------------+--------+-------------------------------+
| Decision made or changed (write the ADR now)                                | no     | Fixed rules over AI is a      |
|                                                                             |        | feature choice, not stack     |
+-----------------------------------------------------------------------------+--------+-------------------------------+

## Flagged concerns
- **Fixed rules are less polished than the AI step.** A new announcement is re-written by the AI for each platform; a
  correction is converted mechanically, so a platform's wording can differ slightly from the original's. Accepted: a correction
  is usually a small change and must not depend on credits.
- **Edited text may differ from the original's per-platform text.** The original went through the AI, the correction does
  not, so the first correction can change how untouched sentences look (for example a heading). The preview is per channel
  group, not a rendering of the text. Recommended: accept; a full per-platform rendering can follow if operators ask.
- **Slack and Discord limits.** A longer correction than the original may exceed a limit the original did not (Discord embed
  description 4096). Requirement 9 refuses it with a plain message.

## Open questions resolved
- AI or fixed rules -> fixed rules (requirement 4).
- Edit plus follow-up on Slack, Telegram, Discord -> that does not happen today; the wording and preview now say so.
- Preview per platform -> yes, per platform group, computed in the browser.
- "Corrected" note in the message -> no.

## Out of scope
- AI formatting of a correction, and a rendered per-platform preview of the text.
- Native formatting for Teams, Google Chat, Mattermost, Rocket.Chat, WhatsApp, Line, Viber, SMS and email corrections.
- Editing attachments, or correcting an announcement that has not been sent.
- Telegram messages split into several parts beyond what `editTelegramParts` already does.
