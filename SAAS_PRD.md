# ChannelOps — SaaS PRD & Architecture

> Multi-tenant B2B platform for any team managing a large network of external
> stakeholders across any messaging platform — Slack, Teams, WhatsApp, Telegram,
> Google Chat, Discord, Line, Viber, Mattermost, Email, SMS, and more.
>
> Write once. Deliver everywhere. Track every response.
>
> **North star metric: first value in under 3 minutes. Full power discovered over time.**

---

## 1. Problem Statement

Any team that manages a large number of external partners, members, or communities
across multiple messaging platforms faces the same operational pain:

- Announcements must be manually copy-pasted into multiple Slack workspaces, Telegram
  groups, WhatsApp groups, Teams channels, and Discord servers. One message goes out
  differently in every channel, or some channels get missed entirely.
- Inbound questions arrive across all those channels simultaneously. There is no central
  view. Things get missed. The team context-switches constantly.
- Partner or member health issues are only discovered when someone complains — never
  proactively.
- Follow-up actions ("confirm you have done X by Friday") are tracked in spreadsheets
  with no accountability mechanism.
- There is no record of what was sent, to whom, when, and whether it was actioned.

Teams solve this today with Make.com, n8n, copy-paste, and manual work across apps.
It is fragile, unscalable, and invisible to leadership.

---

## 2. Who This Is For

**Any team managing 10 or more external stakeholders spread across multiple
messaging platforms — regardless of which platforms those are.**

| Industry                  | Who they manage                                       |
| ------------------------- | ----------------------------------------------------- |
| SaaS platforms            | Enterprise customers, resellers, integration partners |
| Developer tools           | Plugin developers, API customers, solution builders   |
| Media & creator platforms | Influencers, creators, brand ambassadors              |
| Open source foundations   | Contributors, maintainers, ecosystem partners         |
| Fintech                   | Agent networks, banking partners, franchisees         |
| Real estate platforms     | Agents, brokers, property managers                    |
| Event & community teams   | Sponsors, speakers, chapter leads, moderators         |
| Any protocol or network   | Operators, members, registered partners               |

**The unifying pattern:** a central team sending structured communication outward to
many recipients in many channels, while also needing to receive and triage inbound
questions from those same recipients.

**Not a fit (v1):** Internal team comms (use Slack/Teams). Single-channel communities
(use a community platform). B2C customer support (use Intercom or Zendesk).

---

## 3. Core Product Pillars

### Pillar 1 — Broadcast
Write once, send everywhere. One-click announcement to all channels across any
connected platform. Your text is formatted for each platform's native syntax by fixed rules (no AI unless you ask) — Block Kit
for Slack, Adaptive Cards for Teams, HTML for email, plain text for SMS.

### Pillar 2 — Triage
Operators opt specific channels into monitoring. Every inbound message from a
monitored channel is AI-classified (question / incident / status / noise) and routed
to wherever the team works — Slack, Teams, Linear, Jira, PagerDuty, or a webhook.
Team members reply directly from the destination and the reply is sent back to the
partner's original channel, in the same thread where the question was asked.
The full conversation is visible in the ops card. Resolution status syncs both ways.

**Turning it on.** In the app this is the **See partner replies** switch on each row of the
Channels screen. A bar above the list turns it on or off for every channel of one platform
in the current Space (`PATCH /api/channels/monitor`, operators and above; send-only channels are
skipped when turning on). Turning it on shows what the platform still needs, in plain words:
Slack asks for the extra read permission (re-authorisation) and a one-time step in the Slack app,
Event Subscriptions with the address `<API address>/api/connectors/slack/events` and the bot events
`message.channels` and `message.groups`; Telegram asks for Group Privacy to be off in BotFather.
Platforms that need nothing show nothing.

### Pillar 3 — Monitor
Connect any partner's status page or JSON health endpoint. When something deviates
from healthy, an alert goes directly to their channel — before they report it.

### Pillar 4 — Acknowledge & Remind
Any announcement can request acknowledgment from recipients. Partners confirm they
have acted on the message using the mechanism native to their platform — button tap,
reaction, card click, email link, or SMS keyword reply. ChannelOps tracks confirmation
per partner and automatically follows up with anyone who has not yet responded, on a
configurable interval, until all partners confirm or the deadline passes. Operators
see a live progress dashboard and can override, escalate, or end the cycle at any time.
Standalone recurring reminders are also supported independently of announcements.

---

## 4. UI Design Principles

These are the binding design principles for ChannelOps. Every product decision —
screen layout, copy, feature placement, default value, error message — is evaluated
against this list. When in doubt, refer here. When a principle is violated, fix it.

The governing theme is: **earn trust before asking for effort.**

---

### Principle 1 — Show Value Before Asking for Setup

**Statement:** The product must demonstrate its value before requiring the user to
connect anything, configure anything, or input any credentials.

**Implementation:** Demo mode is available on the marketing site and after signup.
The full composer, live platform previews, and link unfurl all work without a connected
channel. The user sees exactly what their announcement will look like on Slack,
Telegram, WhatsApp, and email before they have given us access to any of them.

**Test:** Can a new user understand what ChannelOps does and feel confident it works
for their use case — before touching a single settings screen? If no, we have failed.

---

### Principle 2 — First Real Value in Three Minutes

**Statement:** A new user must be able to connect one channel and send their first
real announcement in under three minutes. Not a demo. Not a tutorial. A real message
to a real channel.

**Implementation:** Onboarding is three steps: connect one channel → write a message
→ send a test. Nothing else is required before that first send. Every additional
feature (scheduling, confirmation tracking, team members, partner tagging) is
discovered progressively after the first value moment.

**Test:** Time a new user from account creation to first successful test send. If it
takes more than three minutes, remove a step.

---

### Principle 3 — Smart Defaults, Not Blank Forms

**Statement:** The product should make the obvious choice for the user whenever
possible. Configuration is a cost we impose on the user. Every default we set
correctly is a decision they do not have to make.

**Implementation:** Channel names are auto-tagged from platform naming conventions.
The composer defaults to sending to all channels in the current context. Confirmation
reminders default to 24-hour intervals. Templates are pre-populated with the most
common structure. The user confirms or adjusts — they do not start from zero.

**Test:** On any setup screen, count the number of required fields with no default.
Each one is a failure to apply this principle. Drive that number as close to zero
as possible.

---

### Principle 4 — One Action at a Time

**Statement:** Never ask the user to make two decisions simultaneously. Every screen
has one primary action. Advanced options are always collapsed unless the user has
explicitly asked for them.

**Implementation:** The composer opens with a blank text area and a Send button —
nothing else. Formatting toolbar is collapsed. Scheduling, confirmation tracking,
and channel filtering are all behind a `[+ Options]` link. Settings pages collapse
advanced fields behind `[Advanced options ▾]`. A user who only ever clicks the
obvious thing gets a fully functional product.

**Test:** Open any screen and count the visible interactive elements. If there are
more than three before the user has done anything, collapse something.

---

### Principle 5 — Zero Technical Knowledge Required

**Statement:** The target user is a community manager or partner lead who uses Slack
and email every day and has never configured a bot. Every feature must work for that
person without documentation, without a help article, and without support.

**Failure conditions** (any of these = a design failure):
- The user needs to copy something from a browser URL bar
- The user needs to run a command in a terminal
- The user needs to read an error message and understand what it means technically
- The user needs to know what a "token," "webhook," "environment," or "endpoint" is
- The user needs to open a help article to complete a task

**Implementation:** Telegram setup requires adding a bot to a group — the chat ID
is captured automatically. Slack setup is an OAuth click. WhatsApp setup is a
guided wizard. No credential copy-pasting anywhere in the primary flow.

**Test:** Give the product to someone who has never seen it and ask them to complete
a specific task without help. Watch where they stop. Fix what caused the stop.

---

### Principle 6 — Plain Language Everywhere

**Statement:** No technical term appears in any customer-facing surface: UI copy,
email, error messages, notifications, onboarding, or documentation. Every word must
mean exactly what the user thinks it means, without a definition.

**Required substitutions (binding — no exceptions):**

| Never say                          | Always say                                   |
| ---------------------------------- | -------------------------------------------- |
| Token expired                      | Connection expired                           |
| Variant                            | Preview                                      |
| Acknowledgment / Ack               | Confirmation                                 |
| Monitoring                         | See partner replies                          |
| Ops alert                          | Partner message                              |
| Environment / staging / production | Test channel / Live channel                  |
| Broadcast                          | Send (or "announcement sent")                |
| Segment                            | Part (e.g. "Part 1 of 2")                    |
| Delivery log                       | Send history                                 |
| Suppress                           | Block                                        |
| Classification                     | AI reading (if shown at all)                 |
| Webhook                            | (describe what it does, never show the word) |
| MCP Server                         | Developer API                                |
| Agent trigger rule                 | Auto-pilot trigger                           |
| Prompt template                    | "What should it say?"                        |

The complete language guide is in §45.6. New terms added to the product must go
through this principle before shipping — if there is no plain-English word for it,
the feature is not ready to ship.

**Test:** Read every word on a screen aloud. If any word would require explanation
to a non-technical person, replace it.

---

### Principle 7 — Never Leave the User Stuck

**Statement:** Every error state, empty state, failed action, and blocked flow must
have exactly one clear next step. The user must always know what to do next. "Something
went wrong" with no action is never acceptable.

**Implementation:** Every error message has the structure: [what happened in plain English]
+ [what to do] + [a button or link that takes them there]. Empty states include a
primary CTA. Disconnected channels always show `[Reconnect →]` inline. Approval
expiry shows `[Reschedule →]`. See §45.3 and §45.4 for the full tables.

**Test:** Find every error message and empty state in the product. Confirm each one
has a clear next action. If it doesn't, it is a bug.

---

### Principle 8 — Be Honest About What the Bot Does

**Statement:** When a channel admin adds the ChannelOps bot to their group, they
have a right to know what the bot is and is not doing. Monitoring (reading inbound
messages) must be disclosed clearly — not buried in terms of service.

**Implementation:** The invite page variant for each channel reflects that channel's
configuration. If monitoring is off, the invite page says the bot posts only. If
monitoring is on, the invite page says the bot reads messages and routes important
ones to our team. This updates automatically when the operator changes the channel
setting. See §5.12 for the invite page spec.

**Test:** If an external admin adds the bot to their group and later discovers it was
reading messages they weren't told about, we have failed this principle.

---

### Principle 9 — Answer Partner Questions Before They Are Asked

**Statement:** After every channel connection, the operator should not have to think
about what to tell their partners. The product generates that answer automatically.

**Implementation:** Every channel connection ends with a platform-specific recipient
kit: what (if anything) partners need to do, in language they can forward directly.
For most platforms the answer is "nothing." For WhatsApp, the kit includes a one-tap
`wa.me` deeplink for saving the number. For Telegram, the kit includes a bot invite
link. All ready to copy, email, or download as a PDF. See §5.15.

**Test:** After connecting a channel, could the operator answer "what do my partners
need to do?" without leaving ChannelOps? If not, the kit is incomplete.

---

### Principle 10 — Speak the User's Platform Vocabulary

**Statement:** The product uses the vocabulary of whichever platform the user is
managing. We do not impose our internal terminology on top of theirs.

**Implementation:**

| Platform                        | We say                | Never say      |
| ------------------------------- | --------------------- | -------------- |
| WhatsApp, Telegram, Line, Viber | Group                 | Channel, room  |
| Slack, Teams, Google Chat       | Channel               | Group, room    |
| Email                           | List                  | Channel, group |
| SMS                             | Number / contact list | Channel, group |

Error messages, settings labels, and onboarding copy all adapt to the platform
being configured. A WhatsApp operator never sees "channel" where "group" is correct.

**Test:** Read every label on a platform-specific settings screen. If the platform's
own users would use a different word, change it.

---

### How These Principles Work Together

Principles 1–2 drive **activation** (getting the user to first value fast).
Principles 3–4 drive **usability** (removing friction from every interaction).
Principles 5–6 drive **accessibility** (ensuring non-technical users are never excluded).
Principles 7–10 drive **trust** (the user always knows what is happening and why).

All product decisions are evaluated against all ten. No principle overrides another.
If two principles are in tension, find a solution that satisfies both — do not
sacrifice one for the other.

**Implementation reference:** §45 (UX Standards) translates these principles into
specific implementation rules: navigation structure, error message templates, empty
state copy, feature discovery patterns, the complete language guide, and accessibility
requirements. §4 is the why. §45 is the how.

---

## 5. Integration Experience — Platform by Platform

### 5.0 Platform-Agnostic Architecture

ChannelOps treats every messaging platform as a **channel adapter** — a pluggable
module handling connection, formatting, delivery, and acknowledgment. The core engine
does not change as new adapters are added.

**Platform families:**

| Family              | Platforms                                          | Formatting                    | Ack mechanism                             |
| ------------------- | -------------------------------------------------- | ----------------------------- | ----------------------------------------- |
| **Workspace**       | Slack, Teams, Google Chat, Mattermost, Rocket.Chat | Rich cards                    | Reaction or card button                   |
| **Messenger**       | Telegram, WhatsApp, Line, Viber                    | Structured messages + buttons | Button postback                           |
| **Community**       | Discord                                            | Markdown embeds               | Reaction (requires full bot, not webhook) |
| **Universal reach** | Email, SMS                                         | HTML / plain text             | Link click / keyword reply                |

A "channel" is platform-agnostic. There is no channel cap. Email contacts are
counted separately from messaging channels and are not capped either.

Customers mix platforms freely:
30 Slack + 20 WhatsApp + 15 Teams + 10 Telegram = 75 channels. There is no cap on channels
or email contacts (ADR 0020); the only limits are seats and credits.

**Why email is counted separately:** Email contacts and messaging channels serve
different mental models and scale differently.

**Bot identity and branding — set expectations before setup:**

Messages arrive from the shared ChannelOps bot identity
(`@ChannelOpsBot`, a Twilio number, a shared email subdomain). Most partners quickly
learn to associate the bot with your organisation. Full branding details per platform
are in **§5.5.8** — read that section before setup if bot identity matters to your use case.

**Variant system** — one rendered payload per platform per announcement:

| Variant      | Used by                                      |
| ------------ | -------------------------------------------- |
| `slack`      | Slack                                        |
| `teams`      | Microsoft Teams                              |
| `gchat`      | Google Chat                                  |
| `mattermost` | Mattermost, Rocket.Chat                      |
| `telegram`   | Telegram                                     |
| `whatsapp`   | WhatsApp Business                            |
| `line`       | Line                                         |
| `viber`      | Viber                                        |
| `discord`    | Discord                                      |
| `email`      | Email                                        |
| `sms`        | SMS (short-form, auto-generated from source) |

---

### 5.0.1 Platform Selection Wizard — No Choice Paralysis

Presenting 11 platform connection buttons to a new customer is overwhelming. We ask
first, then surface only what they need.

**The wizard is not skippable on first visit.** Choosing "I'll configure this later"
is available but explicitly labelled as deferral — the customer sees a note that they
will get all 11 platforms equally weighted, which is the overwhelming state the wizard
exists to prevent.

**Step 1 — how fast do you need your first send?**

```
Before we connect anything — how quickly do you need to send?

  ● Right now (< 5 minutes)
    → Telegram, Slack, Discord are ready today.

  ○ Within a few hours
    → Email (with shared sender) or Slack are ready same day.

  ○ I can wait a few days
    → WhatsApp, SMS (US), Teams, Google Chat require external approvals.

[Continue →]
```

**Step 2 — which platforms do your partners use?**

```
Which platforms do your partners use? (Select all that apply)

☑ Telegram           ☑ Slack             ☐ Discord
☐ WhatsApp           ☐ Microsoft Teams   ☐ Google Chat
☐ Email              ☐ SMS               ☐ Line
☐ Viber              ☐ Mattermost        ☐ Rocket.Chat

Setup time:
  Telegram    ⚡ 2 min    Slack       ⚡ 5 min    Discord     ⚡ 3 min
  Email       🕐 30 min   WhatsApp    📅 1–3 days  SMS (US)   📅 1–2 days
  Teams       📅 1–5 days Google Chat 📅 1–3 days  Line       📅 2–5 days

[Connect selected platforms →]
```

Setup time estimates are shown next to each platform so the customer knows before
they commit whether they are starting a 2-minute connection or a 3-day approval process.

The dashboard now shows only the selected platforms' connection cards. Others are
accessible under "Add more platforms" — never hidden, just not in the way.

If the customer selects a mix of fast and slow platforms:
```
Great choices. Here's your recommended order:

  Start now:    [Connect Telegram →]   (2 min — ready today)
  Start now:    [Connect Slack →]      (5 min — ready today)
  Submit today: [Start WhatsApp →]     (1–3 days — runs in background)

Your trial clock pauses while WhatsApp is pending Meta approval.
```

---

### 5.0.2 Sandbox Testing — No Setup Required

The test-first gate (§7.1) sends to a "sandbox channel." This exists automatically —
no setup, no separate channel the customer must create.

| Platform    | Where the test goes                                          |
| ----------- | ------------------------------------------------------------ |
| Slack       | Private `#channelops-sandbox` channel we auto-create in the workspace |
| Teams       | Private team we create in the customer's tenant              |
| Google Chat | Private Space we create in the customer's Workspace          |
| Telegram    | 1:1 DM between the bot and the customer who triggered the test |
| WhatsApp    | 1:1 message to the customer's own WhatsApp number            |
| Discord     | Private channel in the server                                |
| Email       | Sent to the account owner's email address                    |
| SMS         | Sent to the account owner's phone number (collected at signup) |
| Line/Viber  | 1:1 message to the customer                                  |

Customers immediately see the result in their own device/inbox. No extra configuration.

---

### 5.0.3 Shared Sender Display Name

Messages come from the shared ChannelOps bot/number/address.
The platform username (`@ChannelOpsBot`, a Twilio number) cannot be changed (a per-customer
branded bot is not built yet; it is planned for every customer).

But the **display name** — what recipients actually read — can be customised by every customer:

| What the customer sets    | Where it appears                                         |
| ------------------------- | -------------------------------------------------------- |
| Organisation display name | Bot's intro message, reminder headers, email "From" name |
| Logo / avatar URL         | Email header, Teams app card                             |
| Custom email "From" name  | `"Acme Corp Comms" <announcements@channelops.io>`        |

```
Settings → Branding

Display name:    [Acme Corp Comms              ]
Logo URL:        [https://acmecorp.com/logo.png]
Email from name: [Acme Corp Comms              ]
                 → "Acme Corp Comms" <noreply@acmecorp.channelops.io>   (not built: see the sender note in section 5.12)

[Save →]
```

This is meaningfully different from a fully branded bot (not built yet), where the bot username itself is
branded and the number/domain is owned by the customer. But it reduces confusion
for partners who see "Acme Corp Comms" instead of "ChannelOps" — at no extra cost.

---

### 5.0.4 Platform Connection vs Channel Registration — Two Separate Operations

This distinction is the most important architectural concept for operators who manage
live partner relationships. The PRD treats them together throughout setup sections,
but they are fundamentally different actions with different frequencies.

```
PLATFORM CONNECTION (done once per platform — ever)
─────────────────────────────────────────────────────────────────────
You connect Slack once. You give ChannelOps a bot token for that workspace.
You connect Telegram once. You give ChannelOps the bot.
You connect Discord once. You authorise the server.
You connect WhatsApp once (with the Meta process).

After that, the platform is live. You never repeat this step.

CHANNEL REGISTRATION (done continuously — for the life of the product)
─────────────────────────────────────────────────────────────────────
Every time a new partner joins:
  → you create their Telegram group / Slack channel / Discord server
  → you add it to ChannelOps in 30 seconds
  → it immediately receives announcements and alerts

Every time a new internal need arises:
  → you create the Slack channel for the alert
  → you register it in ChannelOps as a monitoring destination
  → it is live that moment

This happens endlessly. It is normal daily operations, not setup.
```

**Operators should never feel like adding a new channel is a project.**

It must be as fast and natural as adding a new row to a spreadsheet.
Specifically:

- Accessible from **anywhere** in the product — the composer send panel,
  the alert destination picker, the partner page, the channel list, the
  monitoring config — always one click away
- After a platform is connected, adding a new group/channel/server under
  that platform must take under 60 seconds with no page navigation
- The platform credential is reused — the operator does not re-authenticate,
  re-OAuth, or re-paste a token

**The two-layer model in the UI:**

```
Settings → Platforms                    ← manage platform connections (rare)
Channels → [+ Add channel]              ← add individual groups/channels (frequent)
```

The Channels list has a persistent `[+ Add channel]` button that is always visible.
Clicking it opens a modal — no navigation, no page load. The operator stays in context.

**The quick-add modal:**

```
Add a channel
─────────────────────────────────────────────────────────
Platform:
  ● Telegram   ○ Slack   ○ Discord   ○ Email   ○ SMS
  ○ WhatsApp   ○ Teams   ○ Line      ○ Viber   ○ Other

(Shows only platforms already connected — "Connect a new platform →" at the bottom)

For Telegram (already connected):
  How to add this group to ChannelOps:

  1. Copy this link and send it in the Telegram group:
     t.me/ChannelOpsBot?start=add_abc123xyz   [Copy →]

  2. When someone in the group sends that link, ChannelOps detects the group
     automatically and appears here:

     Detected: FastCo Partners Group  (ID: -1001234567890)  [✓ Add this channel →]

  — or —

  Paste the chat_id if you have it:  [                     ]  [Add →]

─────────────────────────────────────────────────────────
Partner to assign (optional):
  [FastCo ▾]   or   [Create new partner: "FastCo" →]

Tags (optional):
  [partners ×] [enterprise ×]   [+ add tag]

Environment:
  ● Production   ○ Test

[Add channel →]   [Cancel]
─────────────────────────────────────────────────────────
```

**Per-platform quick-add mechanics (once platform is connected):**

| Platform        | What's needed                                    | Time  | Method                                                       |
| --------------- | ------------------------------------------------ | ----- | ------------------------------------------------------------ |
| **Telegram**    | Chat ID, or bot-detection link                   | < 30s | Paste invite link in group → auto-detected. Or enter chat\_id directly. |
| **Slack**       | Pick channel from workspace                      | < 15s | Dropdown of all channels the bot has access to in the connected workspace. Bot auto-invited on select. |
| **Discord**     | Paste webhook URL, pick from connected server, or use your own bot | < 20s | ChannelOps lists every text, announcement, voice, stage, forum and media channel in the connected server; tick the ones to connect. |
| **Email**       | Address or list                                  | < 10s | Type or paste. No OAuth needed.                              |
| **SMS**         | Phone number                                     | < 10s | Type or paste.                                               |
| **WhatsApp**    | New group (same WABA)                            | < 30s | Generate bot-add deeplink for the group admin. Bot joins group → auto-detected. |
| **Line**        | Bot deeplink for group admin                     | < 60s | Same pattern as Telegram.                                    |
| **Viber**       | Viber account ID or group                        | < 60s | Bot join link generated.                                     |
| **Teams**       | Select channel in connected tenant               | < 15s | Teams API lists available channels/teams; pick one.          |
| **Google Chat** | Space ID                                         | < 30s | Bot invite link generated for the Space admin.               |
| **Mattermost**  | Channel name in connected instance               | < 15s | Dropdown of available channels.                              |

**Where the quick-add modal appears:**

Not just in the Channels list. It is reachable from:

```
Channels list              → persistent [+ Add channel] in header
Composer → Send panel      → "Channel not here? [Add →]" link in the channel picker
Partner page               → [+ Add channel to this partner →] on the partner detail page
Alert config               → "Destination not here? [Add →]" link in the destination picker
Monitoring config          → same [Add →] link in the target picker
New partner onboarding     → first action in the partner creation flow
```

**New partner onboarding — the most common trigger:**

When an operator creates a new partner entity, the partner creation flow immediately
surfaces the channel add step — because this is always the next thing:

```
New partner
─────────────────────────────────────────────────────────
Partner name:     [FastCo                    ]

[Create and add their channels now →]   [Create partner only]
─────────────────────────────────────────────────────────

  → "Create and add their channels now" opens the quick-add modal pre-assigned to FastCo.
    The operator can add 1 or 5 channels in sequence without leaving the flow.
    Each added channel appears in a list below. "Done" returns to the partner page.
```

This makes "partner joins → group created → ChannelOps updated" a single unbroken
flow taking under 2 minutes regardless of which platform the partner uses.

**Internal channels — same flow, different context:**

Internal alert destinations (a Slack channel for endpoint alerts, a Teams channel
for incident escalation) are added identically. There is no "partner" required —
the partner field is simply left blank. An internal channel is just a channel
with no partner assigned.

```
Add a channel — internal use
─────────────────────────────────────────────────────────
Platform:   ● Slack
Channel:    [#infra-alerts ▾]

Partner:    [None — internal use]
Tags:       [internal ×] [alerts ×]
Purpose:    (informational — not required)
            [Internal infrastructure alerting        ]

Environment: ● Production

[Add channel →]
─────────────────────────────────────────────────────────
```

---

### 5.1 Slack — "Add to Slack" Button

```
[Add to Slack ▶]  →  Slack OAuth  →  Channel picker (search + checkboxes)  →  Done
```

- Token stored in Secrets Manager — customer never sees it
- Bot joins only the channels the customer ticks, never the whole workspace
- A Slack channel shared with another company (Slack Connect) is labelled "Shared with another company" in the picker, with a warning that people from that company can read what is sent; private and shared channels appear only after the bot is added to them in Slack
- A message sent to a shared channel (Slack, or a Telegram group two customers use) always names the sending company: the display name, else the organisation name
- When two customers link the same Telegram group, both can send; the second sees "Another ChannelOps customer also uses this group", and the other customer is never named
- Connecting a workspace that is already connected refreshes the existing connection (no second entry)
- "Choose channels" on the Slack card reopens the picker, with the channels already added ticked
- "Remove" on a channel stops sends to it and has the bot leave when Slack allows; past deliveries stay in the history
- Auto-tagger runs async on import — customer can send while it processes
- Channel picker has search/filter (required for 50+ channel workspaces)

**Progressive scopes:**

| When                                  | Scopes added                                 |
| ------------------------------------- | -------------------------------------------- |
| Installation                          | `chat:write`, `chat:write.public`, `chat:write.customize`, `channels:read`, `channels:join`, `groups:read`, `users:read`, `files:write` |
| Monitoring enabled                    | `channels:history`, `groups:history`         |
| Reminders OR announcement ack enabled | `reactions:read`                             |

In-app re-auth prompt when additional scopes are needed — one click, not a new install.

**User is not the workspace admin (DEV-163, ADR 0031):**

```
Not a Slack admin? Get your admin to connect it
[Make link and message]   a message with a link the admin opens; no ChannelOps login
[Send email]              the same link, emailed to the admin
```

- The link is `<web>/slack-install#<secret>`. It works once, for 7 days, and the owner can cancel it from the list of
  links waiting. The secret is stored as a hash. It is after the `#` in the link, so the first request never carries it; Slack's return step does carry it to the api. At most 5 links wait at a time.
- The admin approves the app in Slack and lands on a plain "Slack is connected" page. The workspace connects at once
  to the owner's Space; it shows "Connected through a link you sent" and can be disconnected like any other.
- An existing connection keeps its Space and origin. If Slack, the email or the link fails, the owner sees the real
  reason, never "Request sent!". A link is refused when its maker is no longer an admin of the org.
- Slack only. Other platforms are tracked as separate backlog items.

**Channel selection at import:**

If a Slack workspace (or any platform) has many channels, the importer shows a selection
step before committing. There is no channel cap (ADR 0020), so every channel can be imported:

```
You have 35 channels in this workspace.

Select the ones to import now. You can add more later.

☑ #partners-emea        ☑ #partners-apac        ☑ #ops-alerts
☑ #rpc-providers        ☐ #general               ☐ #random
... 29 more

[Channels selected: 4]   [Import selected →]   [Import all →]
```

The customer always decides which channels to import. The importer never silently
truncates the list. Channels left unselected can be added later.

**Token expiry / revocation:**
Slack tokens can be revoked by workspace admins at any time. Channel health check
detects this immediately. One-click re-authorize from the channel list — all channel
configuration is preserved, only the token is refreshed.

The health check also asks Slack about each channel itself (`conversations.info`), so an
archived or deleted channel shows as disconnected even while the token is fine, and the
organisation is told once. When the app is subscribed to the `app_uninstalled`,
`tokens_revoked`, `channel_archive`, `group_archive`, `channel_deleted` and `group_deleted` events, the same check runs at
once. A channel the app cannot check (missing read permission) falls back to the token
check. Disconnecting Slack also revokes the token at Slack (`auth.revoke`); if Slack does
not confirm, the connection is still disconnected and the admin is told to remove the app
in Slack as well.

**Slack app listed in workspace app directory:**

When the ChannelOps Slack app is installed in any workspace, it appears in that
workspace's installed apps list — visible to all workspace members and admins.
It shows the app name "ChannelOps," the ChannelOps logo, and links to channelops.io.
Partners' IT administrators who audit installed apps will see this.

This is disclosed at connection time:

```
ℹ When installed, the ChannelOps app appears in this workspace's app directory
  visible to all members and admins as "ChannelOps."

  Registering your own Slack app under your own name and logo is not built
  yet; it is planned for every customer.

  [Continue with ChannelOps app →]
```

**Moving a Slack app you already use (built; DEV-167):**
A team whose Slack app already works elsewhere moves it, and its channels, in one guided flow:
Settings → Platforms → Slack → More ways to connect → "Move a Slack app you already use here".
Org Owners and Org Admins only. Six numbered cards, then the channels:

```
1  Copy the app's keys: a name for it here, Client ID, Client Secret, Signing Secret. A
   warning says the Events and Interactivity addresses will point at ChannelOps, so replies,
   removal events and button taps from this app go here only; "I understand, and the old
   system does not need these." must be ticked. Nothing changes in Slack before step 6.
2  Choose how to set the app up: keep what it has and add only what is missing (steps 3 to 5),
   or replace its manifest with ours (a fold; warned as best for a new, empty app).
3  Add the permissions: a "Go to" click path with arrows, then the permission names.
4  Subscribe to events: the same.
5  Set the three addresses (Redirect URL, Events Request URL, Interactivity Request URL),
   each with its own click path and a Copy button.
6  Install in Slack. A workspace that needs an admin to approve the app stops at Slack's
   "Submit Request"; the install finishes after approval.
```

A saved app that is not installed yet brings these steps back from Manage → "Set up in
Slack", with the addresses read again. After install the person lands in the channel picker,
which says which app is installed in which workspace and names any permission Slack did not
grant, with "Install again". Slack lists only the private or shared channels the app is already
in, so the picker says how to add the app to a channel. Channels get one audience per batch
(live needs one, ADR 0032) or Test. A tap on a Confirm button in a message of the app goes to
`POST /api/connectors/slack/apps/:id/interactions`, signed with that app's own Signing Secret,
and is recorded only for channels of the app's own organisation. Slack does not reveal an
app's name from its keys, so the name is typed. Not included: reading the app's current
manifest, stopping the old system, importing history.

**Multi-workspace — adding channels from different Slack workspaces:**

Partners at different companies use different Slack workspaces. The ChannelOps
bot cannot cross workspace boundaries with one token. Each additional workspace
requires a separate OAuth connection.

The quick-add modal handles this explicitly:

```
Add a Slack channel

  Connected workspaces:
  ✓ Acme Corp workspace  (acmecorp.slack.com)  [16 channels]

  [Select a channel from this workspace ▾]   [Add →]

  ─── Adding a channel from a different workspace? ───
  [Connect another Slack workspace →]
  → New OAuth. Settings for all existing channels are unchanged.
```

Multiple connected workspaces appear as separate groups in the channel list and
send targeting picker. There is no limit on the number of connected workspaces or channels.

**Slack Connect — cross-org shared channels:**

Slack Connect channels are shared between two (or more) separate Slack workspaces.
They are a common pattern for enterprise partnerships: Acme Corp and FastCo share
a `#acme-fastco` channel that appears in both companies' Slack instances.

ChannelOps treats Slack Connect channels differently from standard channels in
two specific ways:

1. **Bot invite requires both workspace admins.** A Slack Connect channel is owned
   by the inviting workspace but visible in both. The ChannelOps bot must be invited
   from the workspace that owns the channel (the workspace whose Slack token is
   configured in ChannelOps). If the operator's workspace is the *guest* side of
   the channel, bot invitation may be blocked by the owning workspace's admin settings.
   ChannelOps detects this and shows:

   ```
   ⚠ #acme-fastco appears to be a Slack Connect channel owned by another workspace.
     The bot may not be invited. Contact the channel owner to allow external app access,
     or use the manual channel ID method.
     [Enter Channel ID manually →]
   ```

2. **Monitoring scope.** The ChannelOps bot only reads messages sent while it is a
   member. In a Slack Connect channel, messages from the *other* workspace's members
   are visible to the bot exactly like any other channel member's messages —
   this is expected Slack Connect behaviour and is disclosed in the monitoring
   invite page variant (§5.12).

No special configuration is required once the bot is invited. A Slack Connect
channel is registered, targeted, and monitored exactly like a standard Slack channel.
The display name in ChannelOps shows the channel name as seen in the owning workspace.

---

### 5.2 Microsoft Teams — "Add to Teams" App

Enterprise standard. Teams is dominant outside tech. Any customer whose partners use
Microsoft 365 needs this.

```
[Add to Teams ▶]  →  Azure OAuth  →  Select Team + channel  →  Done
```

- Bot Framework + Azure bot registration — we handle all of this, customer sees nothing
- **Adaptive Cards** for announcements and reminders — supports native "✓ Done" button
  that updates the card in-place; no reaction polling needed
- Inbound monitoring via Teams webhook

**Critical: tenant admin approval required before any user can install**

Unlike Slack (where a workspace admin approves individual app installs), Teams requires
the IT admin to allow the app in the **Teams Admin Center** before any user in the
organisation can even see the install option. This is an org-wide IT governance step.

```
⚠ Teams app installation requires your IT admin's approval.

This is a one-time step for your organisation. It typically takes:
  • Small companies (< 100 people): same day
  • Mid-size (100–1,000): 1–5 business days (change management process)
  • Enterprise (1,000+): 1–4 weeks (security review)

[Send approval request to IT admin →]   ← generates email with Teams Admin Center link

We'll email you when your admin approves. Your setup is saved.
```

While waiting, we actively push: "Connect Telegram or Slack while Teams is pending
— they're live in 60 seconds."

**External / partner channels:**

Teams cross-tenant channels are significantly more complex than Slack. Options:
- **Guest access:** Partner is invited as a guest to the customer's own Teams. Free
  but requires the customer's tenant to allow external guests (admin setting).
- **Shared channels (Teams Premium):** Requires both tenants to have Teams Premium.
  Expensive and not widely deployed.

For "channels the customer doesn't own" in Teams, we recommend the customer invite
the partner as a guest to their own Teams workspace rather than trying to install
the bot in the partner's tenant. The Invite Admin flow generates an invitation that
explains this clearly to the partner.

---

### 5.3 Google Chat (Spaces) — "Add to Google Workspace"

```
[Add to Google Chat ▶]  →  Google OAuth  →  Select Space  →  Done
```

- Google Chat API + service account (we provision; customer never sees credentials)
- Cards v2 for announcements and reminders — button ack supported
- Inbound monitoring via Cloud Pub/Sub

**Workspace admin approval required:**
Same pattern as Teams — a Google Workspace admin must allow third-party apps in the
Admin Console before users can add them to Spaces.

```
⚠ Your Google Workspace admin must allow this app before you can connect.
[Send approval request to admin →]  →  Admin Console direct link in email
```

**External Space limitation:**
Adding external guests to Google Spaces requires **Google Workspace Business Plus or
higher**. Customers on Starter/Standard Workspace cannot add external partners.

We surface this at connection time:

```
ℹ To add external partners to this Space, your organisation needs
  Google Workspace Business Plus or higher.
  Your current plan: Business Starter (external guests not supported)

  Alternatives for reaching this partner:
  → Invite them via Telegram (60 seconds)
  → Add them to a Slack channel (if they use Slack)
```

---

### 5.4 Telegram — Add Bot to Group, Done. No chat_id. No Commands.

The single biggest setup blocker for Telegram is historically the chat_id —
a negative number the user must find by opening a raw API URL and parsing JSON.
ChannelOps eliminates this entirely. The user never sees a chat_id.

**Channel add flow — three steps, all on mobile:**

```
Step 1: Click [Add a Telegram group →]
        → Dashboard shows: "Add @ChannelOpsBot as an admin to your Telegram
          group, then come back here."
        → [Open Telegram →]  (deep link opens Telegram directly)

Step 2: In Telegram, the user adds @ChannelOpsBot to their group as admin.
        The bot receives a `my_chat_member` event when added — it knows the
        group name and chat_id automatically. No user input needed.

Step 3: Dashboard updates in real time (polling every 3s):
        ✓ "FastCo Partners Group" detected — ready to use
        [Send a test message →]
```

The user never sees a chat_id. They never open a browser URL. They never type
a number. The bot detects itself being added and registers the group automatically.

**What if the user closes the tab before the bot is added?**
The session token in the deep link is valid for 24 hours. When they add the bot
later, the group registers itself and sends a push notification:
"FastCo Partners Group is ready — [View in dashboard →]"

**What if the user adds the bot but it doesn't appear?**
The dashboard shows a "waiting" state with a troubleshooter:
```
  Waiting for @ChannelOpsBot to be added to a group...

  Still not working?
  • Make sure you added the bot as admin (not just member)
  • Make sure the group is not restricted (some corporate Telegram accounts
    block bots by policy)
  [Retry →]   [Talk to support →]
```

**What if the bot is already in the group from a previous attempt?**
The bot sends a self-identification message when added: "ChannelOps is now
connected to this group." If the bot is already a member, the user can type
`/connect` in the group and the bot re-registers — no need to remove and re-add.

**Branded bot, zero BotFather (not built yet; planned for every customer):**
Customer types a display name, we provision the bot via our service accounts.
At offboarding, we transfer the bot to the customer's own Telegram account.

No codes. No commands. Works from a phone in 60 seconds.

**Ack model:**
Inline keyboard button. After tap: keyboard replaced with "✅ Confirmed by @username
at [time]" — visible to the whole group.

**Bot "About" text — visible to all group members:**

Every Telegram bot has an "About" description visible when any group member taps
the bot's name. By default this shows generic ChannelOps copy. Operators can set their own:

```
Settings → Branding → Telegram

  Bot display name:  [Acme Corp Comms          ]
  Bot "About" text:  [Official partner communications bot for Acme Corp.
                      Questions? Email partners@acmecorp.com  ]
                     ← Max 120 characters. Visible when partners tap the bot.

  [Save → pushes to Telegram Bot API within ~1 min]
```

Partners who tap the bot and see relevant org-specific text
are significantly less likely to question or remove it.

**Moving a bot you already use (built; DEV-166):**
A team whose bot already works elsewhere (its own script or another tool) moves it, and its
channels, in one guided flow: Settings → Platforms → Telegram → Other ways to add →
"Move a bot you already use here". Org Owners and Org Admins only.

```
Step 1  Paste the token. We show the bot's name and where Telegram delivers its messages
        today. If that is somewhere else, the person must tick "I understand" first.
Step 2  Rows of Chat ID + Name (up to 30; pasting several IDs fills one row each; the Name
        fills from Telegram's title and can be changed, and is required), one audience for the batch, Live or Test. "Check these channels" asks Telegram about
        each: the bot is there and can post, and no other company uses the chat. The result
        shows on the row. Changing a row clears the results.
Step 3  Confirm names the bot. An optional test message (off by default, text editable,
        prefilled "Test message, please ignore.") goes to each added channel.
```

Nothing changes before step 3. Connecting moves the bot's incoming messages (replies, button
taps) to ChannelOps, so the system that received them stops getting them; sending with the same
token still works elsewhere. Telegram cannot list a bot's chats, so channels are always supplied
by the person. "Add a channel or group by chat ID" fills and requires the Name the same way.
Not included: finding channels automatically, importing history, per-channel
audiences, stopping the old system.

---

### 5.5 WhatsApp Business API — The Most Complex Platform

The biggest reach gap but also the most operational constraints. Understanding all of
them upfront prevents silent failures in production.

#### 5.5.0 Linked-phone method (unofficial, optional)

Besides the official Meta Cloud API route, an organisation can link a phone as a WhatsApp companion device (QR code or pairing
code). It is unofficial: WhatsApp's terms forbid unofficial clients and bulk automation, and it can ban the number, so the
method is off by default, is switched on per organisation by staff, and shows a plain risk notice the owner accepts. It sends
only to groups and channels the number may post in, never to individual people, and never adds or removes members. A separate
`whatsapp-linked` process holds the connections; every send goes through limits staff set in the admin app (one at a time per
number, a rest after a burst, a daily cap with a warm-up, quiet hours, a circuit breaker). Messages that cannot go out wait and
are sent when the phone is linked again, or given up after 7 days. In the admin app staff switch the method on for an
organisation or for everyone, change every limit, give one organisation its own value, and see every linked number, each with a
reason and an audit entry: any staff member can pause or resume a number, and a super admin can set its proxy or unlink it.
Details and the decision are in ADR 0043 and
`docs/work/DEV-190-whatsapp-companion-device/`.

#### 5.5.1 Connection Flow

```
[Add WhatsApp ▶]

Step 1: Do you have a business phone number?
        ○ Yes — enter it: [+44 7700 900000     ]
        ○ No  — [Get a virtual number for $2/mo →]
                 We provision a Twilio number instantly. No phone needed.

Step 2: [Connect via Twilio →]
        We provision through Twilio's WhatsApp Business API.
        No Meta developer account required.

Step 3: Verify — OTP sent to your number
        [_ _ _ _ _ _]  [Verify →]

Step 4: Meta Business Verification — pending
```

**Virtual number option** is important: many SaaS companies do not have a dedicated
operations phone number. The $2/mo Twilio virtual number removes this blocker.

**WhatsApp = broadcast, not group chat — clarify before connection:**

Before the customer proceeds past Step 1, we surface this once:

```
⚠ How WhatsApp Business API works:

  Your partners receive messages individually — like BCC email.
  They cannot see or reply to each other. This is a WhatsApp
  platform constraint, not a ChannelOps limitation.

  If your partners need to discuss with each other in a shared space,
  Telegram groups allow full multi-participant conversation and take
  2 minutes to set up.

  [I understand — continue with WhatsApp →]   [Set up Telegram instead →]
```

**No personal Facebook account required — BSP model:**

ChannelOps provisions WhatsApp Business Accounts as a registered Meta Business
Solution Provider (BSP) using a System User — not a personal Facebook account.
The customer never needs to link a personal profile. If the person who set up
the account leaves the company, the WABA remains fully operational and can be
transferred to a new admin. This is disclosed at connection time:

```
ℹ Your WhatsApp Business Account is managed by ChannelOps as your BSP.
  No personal Facebook account is required. If your team changes, your
  WhatsApp channel is unaffected.
  [Learn more about how this works →]
```

#### 5.5.2 Meta Business Verification — The 1–3 Day Wait

This is an external regulatory process. We cannot shorten it, but we can stop it
from causing churn.

```
WhatsApp — Pending Meta approval
────────────────────────────────────────────────────────
  ✓ Phone number verified
  ✓ Twilio provisioned
  ⏳ Meta Business verification (currently: day 1 of ~2)

  We'll email you the moment it's approved.

  While you wait:
  → Connect Telegram in 60 seconds [→]
  → Connect Slack if your partners use it [→]
  → Start composing your first announcement [→]
```

Dead wait time becomes productive onboarding time.

#### 5.5.2a The official route, end to end (ADR 0045)

This is how the Meta Cloud API route behaves today. Where it differs from the design notes below, this section wins.

- **Connect:** phone number ID, access token, WhatsApp number and the WhatsApp Business Account ID (the token is checked
  against that account). An App Secret is optional; with it the webhook signature is checked per connection, otherwise the
  platform `WHATSAPP_APP_SECRET` is used. The trial is no longer paused while Meta approves anything.
- **Inside the 24 hour window** (the partner wrote in the last 24 hours) the full message goes out as text.
- **Outside the window** the worker sends one approved notice template, `channelops_announcement_notice` ("New announcement
  from {{1}}: {{2}}. Reply to read it."), created with **Create the notice message** on the templates screen. The delivery
  shows **Waiting for reply**. Without an approved notice the delivery fails with a plain reason and nothing is charged.
- **When the partner replies** (any message) the window opens and the full text follows, newest waiting announcement first,
  one a second, sent once. The notice is the charged send. A delivery still waiting after 7 days fails with "No reply within 7
  days, so the full message was not sent."
- **Delivery marks:** Meta's status webhook sets Delivered and Read on the delivery, never moving backward. Template approval
  changes arrive by the `message_template_status_update` webhook, so the screen updates without pressing sync.
- **Errors** from Meta are shown in plain English (token rejected, notice not approved, number cannot receive, slowing down).
- **Health:** the worker asks Meta about the sending number; only a rejected token marks the channel disconnected.
- `WHATSAPP_GRAPH_VERSION` sets the Graph version (default `v27.0`).

#### 5.5.3 Message Templates — Critical Missing Piece

WhatsApp Business API enforces a **24-hour session window**. If a recipient has NOT
messaged your number in the past 24 hours, WhatsApp **requires a pre-approved template**
for the first message. Free-form messages to new recipients are silently rejected.

This will cause production failures if not handled correctly.

**How we handle it:**

When a WhatsApp Business account is approved, we immediately submit a set of templates
for Meta approval (typically 1–2 hours). We submit two categories:

**Standard (text-only) templates:**
```
  ✓ "Action Required — {{announcement_title}}"
  ✓ "Important Update — {{announcement_title}}"
  ✓ "All Clear — {{announcement_title}}"
  ✓ "Maintenance Notice — {{announcement_title}}"
  ✓ "This announcement channel has been closed."   ← farewell on partner suppression
```

**Interactive (button) templates** — required for ack reminders when session has expired:
```
  ✓ "Reminder — {{action}} due by {{deadline}}"
     + [✓ Done] [We need more time]  ← postback buttons included in template
```

Interactive templates with postback buttons require a **separate Meta approval** beyond
standard text templates. Both are submitted simultaneously at account approval.
Without the interactive template, ack follow-up reminders to WhatsApp recipients
with expired sessions would fall back to text-only (no button), silently breaking
one-tap acknowledgment. We prevent this by pre-approving the interactive variant.

**Template rejection handling — never silent:**

Meta frequently rejects interactive templates for reasons unrelated to content
(formatting, button text length, category mismatch). Each rejection scenario is
handled explicitly:

| Scenario                                | What the operator sees                                       | What ChannelOps does                                         |
| --------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------ |
| Both templates approved                 | Nothing — full functionality active                          | Normal operation                                             |
| Standard approved, interactive rejected | Banner in ack config: "WhatsApp button template pending — follow-ups will be text-only until approved" | Auto-resubmit with corrected template; notify when approved  |
| Both rejected                           | Email + in-product alert with rejection reason and common causes listed | Escalation to ChannelOps support; editable template text for resubmission |
| Standard rejected                       | Email + in-product alert; sending blocked until resolved     | Escalation to ChannelOps support                             |

No template rejection is ever silent. The operator always knows the state of
their templates and what the fallback behaviour is until approval is granted.

Custom templates can be added by every customer.

**First-message handling in the dispatcher:**

When sending to a WhatsApp recipient, the dispatcher checks whether they have an
active 24-hour session:
- **Session active** → send free-form message (full formatted content)
- **No session** → send the most relevant pre-approved template, with a link to the
  full announcement

The operator sees this in the delivery log:
```
WhatsApp — Partners Group
  ✓ 18 recipients: full message delivered (active session)
  ℹ  6 recipients: template used (no prior conversation)
     [View template sent →]
```

Operators are never surprised by silently failed WhatsApp sends. The log always
explains what was sent and why.

#### 5.5.4 Partners Must Save the Number First

WhatsApp's anti-spam system is more aggressive for numbers that recipients have
not saved as a contact. First messages from unsaved numbers may be blocked or
flagged as spam.

After WhatsApp goes live, the onboarding flow includes a "share your number" step:

```
✓ WhatsApp is live! One step before your first message:

Ask your partners to save your WhatsApp number as a contact.
Share this link — one tap saves the contact automatically:

  wa.me/+14150000000?text=Hi

[Copy link]  [Share via email]  [Share via Telegram]
```

This is a one-time step. Once partners have the number saved, all future messages
arrive normally.

**The circular bootstrap problem — when WhatsApp is your ONLY channel to a partner:**

If you have no other way to reach a partner (no email, no Slack, no Telegram), you
cannot send them the "save our number" link via ChannelOps WhatsApp — because they
haven't saved the number yet.

Options:
1. **Send from your personal WhatsApp.** The operator sends the wa.me link from their
   own personal phone. One-time only. Not through ChannelOps.
2. **Use email or SMS as the bootstrap channel.** Even if not managing email/SMS
   through ChannelOps long-term, add the partner's email/phone temporarily to send
   the one-time "save our number" instruction.
3. **Reach out before setting up ChannelOps.** If you already communicate with
   partners on any channel, share the wa.me link there before going live.

We surface this at WhatsApp go-live with platform-specific wording:

```
How will you share the "save our contact" link with partners who don't have your
number saved yet?

○ I'll share it via email or another channel I already use with them
○ I'll message them from my personal WhatsApp (one time only)
○ I'll add their emails temporarily and send it through ChannelOps Email

[Choose and continue →]
```

#### 5.5.5 Group Messaging

**Critical monitoring limitation — WhatsApp group message delivery:**

WhatsApp Business API does **not** deliver all group messages to the bot. In a WhatsApp
group, the bot only receives messages that **@-mention** the bot's number. Ordinary
group conversation is not visible to the bot.

This means:
- **Announcements and reminders:** unaffected — the bot sends out just fine
- **Inbound monitoring and ack:** if a partner types a reply without @-mentioning
  the bot, it is NOT received, classified, or routed to the ops channel

WhatsApp groups should be treated as **send-and-remind channels only**. Monitoring
and inbound question detection on WhatsApp groups is not reliable and is disabled
by default. The monitoring toggle is hidden for WhatsApp group channels with an
explanation shown if the operator tries to enable it:

```
ℹ WhatsApp group monitoring is limited.
  The WhatsApp Business API only delivers messages that @-mention the bot.
  Ordinary group replies are not received.

  For full monitoring, use Telegram groups (all messages received) or
  add this partner to a Slack/Teams channel instead.
```

Acknowledgment on WhatsApp groups DOES work — the ack button tap is a postback event,
not a message, and is always delivered regardless of group message visibility.

WhatsApp groups require the group admin to have the business number saved AND then
manually add it. The Invite Admin flow generates a pre-filled WhatsApp message:

```
Share this with the group admin:

wa.me/+14150000000?text=Hi+I+want+to+add+you+to+our+group

Admin taps → WhatsApp opens → they see the number → save as contact → add to group
```

**Broadcast lists vs groups:**
WhatsApp broadcast lists (1-to-many, not a group) have a **256-contact hard limit**
per list. For customers with large partner networks, the dispatcher automatically
splits into multiple broadcast lists. The operator sees one "list" in the dashboard;
the splitting is transparent.

#### 5.5.6 Branded Number (not built yet; planned for every customer)

Customers connect their own WhatsApp Business number via the Meta Cloud
API directly. Their partners already have the number saved as a contact — trust is
established before the first message. No templates needed for ongoing partners.

#### 5.5.7 Recipient Collection — How Contacts Get Into the System

For chat platforms (Slack, Teams, Telegram, Discord, Google Chat, Mattermost, Line,
Viber), there are no individual contacts to import — the bot joins the group/channel
and can message everyone already in it. Nothing to collect or upload.

For **Email, SMS, and WhatsApp broadcast lists**, recipients are individual people and
their contact details must be in the system first.

**Three ways contacts come in:**

**Manual entry (good for small lists)**

```
Add recipients to: EMEA Partners Newsletter

Email:  [ sarah@partner1.com   ]  [+ Add]

Recipients added (2):
  sarah@partner1.com  ✓  (validated)
  john@partner2.com   ✓  (validated)
  bad-address@@broken  ✗  (invalid — not added)
```

Each entry is validated in real time. Typos are flagged immediately, before they
silently fail at send time.

**CSV upload (bulk import, any size)**

```
[Download CSV template →]

Upload CSV:  [Choose file]  or  drag and drop here

Your file: contacts.csv (47 rows)
Preview:
  name              email                    phone
  Sarah Chen        sarah@partner1.com       +442071234567
  John Smith        john@partner2.com        +12025551234
  ...

Columns detected:  name ✓   email ✓   phone ✓
Errors (2 rows):   rows 12, 31 — phone missing for an SMS list  [Review →]

[Import 45 contacts →]
```

The template is always downloadable. Customers fill it in and upload it — they never
have to guess column names or format. The importer shows a preview before anything
is saved, and lists every error with the row number.

Supported formats: `.csv`, `.xlsx`. Phone numbers accepted in any format
(with or without country code, spaces, dashes) — we normalise to E.164 on import.

**CRM / system sync**

```
Connect your contacts system:

[HubSpot]  [Salesforce]  [Pipedrive]  [Airtable]  [Notion]
                          or  [Use our webhook API →]

→ New contacts in your CRM are auto-added to ChannelOps lists.
→ Contacts removed in your CRM are auto-removed (no stale entries).
```

Non-technical customers choose from the list and go through a standard "Connect"
OAuth screen (same as connecting Slack or Google). Technical teams can use the
inbound webhook endpoint. Both keep lists in sync automatically — no repeat imports.

**WhatsApp groups — no import step needed**

Groups work differently. There is no list to import. Instead:

1. The operator (if they are the group admin) adds the bot phone number to the
   WhatsApp group — same as adding any other participant.
2. If someone else is the group admin, the operator uses the Invite Admin flow
   (§5.12) to send them a one-tap link.

Once the bot is a group member, it can message everyone in the group. No phone
numbers need to be collected. The group already has its members.

The only prerequisite: **the group admin must save the bot's number as a contact
before adding it.** We generate a one-tap `wa.me` link that does this automatically.

---

### 5.5.8 Branding — What Recipients Actually See

This table is the honest answer to "will my partners know this is from us?".
If a customer needs full brand ownership, they need to know before they sign up —
discovering it after paying causes churn.

| Platform                             | What partners see today (every customer)                      | Fully branded (not built yet; planned for every customer) |
| ------------------------------------ | ------------------------------------------------------------ | --------------------------------------------------------- |
| **Slack**                            | Bot name: `@ChannelOpsBot` · "Acme Corp" display name + logo in messages | Own bot name: `@AcmeBot` (own Slack app registration)     |
| **Telegram**                         | Bot: `@ChannelOpsBot` · "Acme Corp" display name · custom About text | Own bot: `@AcmeCorpBot`                                   |
| **WhatsApp**                         | Shared Twilio number · "[Acme Corp]" text prefix · display name | Own WhatsApp Business number                              |
| **SMS**                              | Dedicated Twilio long code (credit-funded) · "[Acme Corp]" text prefix | Own short code or long code                               |
| **Email**                            | From: "Acme Corp Comms" `<noreply@acmecorp.channelops.io>`; custom domain `<noreply@acmecorp.com>` once verified | Same                                                      |
| **Teams**                            | Messages posted as "ChannelOps" app · custom display name in card | Own Azure bot registration                                |
| **Discord**                          | Bot: `@ChannelOpsBot` · ChannelOps logo · shared bot (max 100 servers total) · custom display name and avatar | Own Discord app (own bot, own branding)                   |
| **Line**                             | `@ChannelOpsBot` (verified green badge) · display name       | Own LINE Official Account                                 |
| **Viber**                            | ChannelOps service account · display name                    | Own Viber Business Account                                |
| **Partner portal link**              | `channelops.io/portal/...` · "Powered by ChannelOps"; company subdomain `acmecorp.channelops.io/portal/...` with a small footer link | `portal.acmecorp.com` · no ChannelOps mention             |
| **Email ack link**                   | `channelops.io/ack/...`; company subdomain `acmecorp.channelops.io/ack/...` | `acmecorp.com/ack/...`                                    |
| **Invite page**                      | `channelops.io/invite/...` · "Powered by ChannelOps"; company subdomain `acmecorp.channelops.io/invite/...` with a small footer | `connect.acmecorp.com/invite/...` · no mention            |
| **Slack app in workspace directory** | Listed as "ChannelOps" in all workspace app directories      | Listed under own app name and logo                        |
| **What partners can Google**         | Twilio number → Twilio/ChannelOps. `@ChannelOpsBot` → ChannelOps product page | Own number and own bot — points to customer's org        |

> **Not built:** the company-subdomain and custom-domain addresses in the Email, Partner portal link, Email ack link and Invite page rows. Invite links use `WEB_APP_URL` and invite mail uses the company's verified email domain or `EMAIL_FROM`, on every plan (see the note in section 5.12).

**Setting expectations before confusion:**

When a new channel is connected for the first time, we show:

```
✓ #partners-emea connected.

Your partners will see messages posted by @ChannelOpsBot with "Acme Corp" in the header.
Most partners quickly learn to associate the bot with your organisation.

If you want messages to appear entirely under your own brand:
  → Dedicated number for WhatsApp: available as add-on ($2–5/mo)
  → SMS dedicated number: included via SMS credits (see Settings → SMS)
  → Fully branded bot on all platforms: not built yet (planned for every customer)
  [Learn more →]
```

No surprises. The customer knows what they're getting before they send to real partners.

**Slack bot rename — self-serve partial branding:**

On the Slack workspace level, the bot's display name can be changed. This is not
the same as a branded bot (the username `@channelopsbot` remains in the workspace
URL) but it changes what users see in messages. The bot's display
name in Slack is set to the org's display name automatically.

```
Slack workspace: Acme Corp workspace
Bot display name:  Acme Corp Announcements   ← set from org display name
Bot username:      @channelopsbot             ← shared, cannot be changed (own bot not built yet)
Bot avatar:        Acme Corp logo             ← set from branding settings
```

This is enough for most use cases. A bot with its own username is not built yet.

**Logo upload and what partners see (Settings → Branding):**

- A customer uploads one logo (PNG or JPG, up to 1 MB) with a preview, and can replace or remove it. It is stored in
  object storage under the org's own folder and the saved address is `orgs.logo_url`. A public storage address
  (`R2_PUBLIC_URL`) is required, because Slack fetches the logo by its address. Addresses saved before upload existed
  keep working.
- Slack messages carry the org display name and the logo. When a Slack connection was made before the
  `chat:write.customize` permission was requested, Branding says so and asks the customer to reconnect Slack.
- Telegram, shared bot: the bot's picture stays the ChannelOps picture; the org display name is the first line of each
  message. Branding says so in plain words and sends no picture with messages.
- Telegram, the customer's own bot: a button "Use my logo as the bot's picture" sets the logo as the bot's picture
  (Bot API `setMyProfilePhoto`, JPG only). With a PNG logo the page asks for a JPG instead.
- One plain line says a Slack app under the customer's own name is planned.

**Self-serve branding add-on:**

Any customer can optionally purchase a "Branded Reach" add-on for $49/mo that includes:
- Dedicated WhatsApp number (Meta-registered to org name)
- Custom Telegram bot username (`@YourOrgBot`) provisioned under our service account

Note: SMS dedicated numbers are provisioned for all customers via the credit system (see §5.11).
The Branded Reach add-on does not apply to SMS — every customer already gets their own number.

This is not the same as a fully branded bot (the customer doesn't own the bot). But it
closes the gap between "shared everything" and a branded sender. Self-serve, activates
in under 24 hours.

**WhatsApp Business Profile editor (dedicated number required):**

For customers with a dedicated WhatsApp number, ChannelOps exposes a
WhatsApp Business Profile editor so operators can manage their business identity
without needing to log into Meta Business Manager:

```
Settings → Platforms → WhatsApp → Business Profile

  Business name:        [ Acme Corp Partner Network              ]
  Description:          [ Official partner updates from Acme Corp ]
                          (max 256 chars)
  Category:             [ Technology ▾ ]
  Website:              [ https://developers.acmecorp.com         ]
  Email:                [ partners@acmecorp.com                   ]
  Profile photo:        [ 🖼 Current logo (512×512px) ]  [Change →]

  [Save changes →]
```

Changes are pushed to the Meta API immediately. Partners see the updated profile
in their WhatsApp contacts within minutes. This editor is not available on
the shared number — shared numbers display ChannelOps's registered profile.

**WhatsApp number migration:**

When a customer wants to migrate an existing WhatsApp Business number to
ChannelOps (e.g., migrating from direct WhatsApp Business App or a competing BSP),
the Settings page provides a guided migration flow:

```
Settings → Platforms → WhatsApp → Number migration

  I want to migrate an existing number to ChannelOps.

  Before you start, check:
  ✓ The number must NOT be currently registered to another BSP
  ✓ If it's on WhatsApp Business App: you must delete the app's registration first
  ✓ If it's on another BSP: contact them to release the number first (1–3 days)

  Number to migrate: [+1 (415) 555-0198  ]

  [Start migration →]  (takes 10–30 minutes; your number will be unreachable during migration)
```

Status screen during migration:
```
  Migrating +1 (415) 555-0198 to ChannelOps...

  ⏳ Step 1/3: Verifying number ownership (OTP sent to +1 415-555-0198)
      Enter the OTP you received: [ 6-digit code ]

  ○ Step 2/3: Registering with Meta Business Platform
  ○ Step 3/3: Activating on your ChannelOps account
```

If the migration fails (common: number still registered elsewhere), the error
explains the exact step to take next. A support link is always available.

**WhatsApp read receipt disclosure in delivery log:**

WhatsApp's delivery API returns three states: sent, delivered, and read. ChannelOps
shows all three in the delivery log but adds an inline disclosure for "read":

```
Delivery log — WhatsApp

  +1 (415) 555-0198   Delivered  14 Nov 09:42
  +44 20 7946 0958    Delivered  14 Nov 09:42
  +65 6123 4567       Read ✓✓    14 Nov 09:43  ⓘ

  ⓘ "Read" means the message was opened on the recipient's device.
    It does not confirm they took action. Use acknowledgment tracking
    to confirm action completion. [Enable ack tracking →]
```

This prevents operators from treating "read" as "done" — a common misinterpretation
that leads to under-use of acknowledgment tracking.

---


#### Several bots and apps in one organisation (ADR 0033)

A customer can connect more than one Telegram bot and more than one Slack app of their own, so partners see the name,
picture and description the customer chose for each.

- **One connection per bot or app.** Each has its own look: name, description and picture. The look is the connection's;
  the organisation's branding is the default when a field is empty, and a Space can show a bot or app differently
  (Space, then bot or app, then organisation).
- **Adding one.** The customer makes it with step-by-step help (BotFather for Telegram; api.slack.com/apps for Slack, then
  pastes the Client ID, Client Secret and Signing Secret and the two addresses we show into Slack and installs it). Keys are
  encrypted and never shown again. Or they ask us to make it (see 7.0.5).
- **Choosing at send.** "Send through" appears when there is something to choose (two or more Telegram bots, or any own Slack
  app) on the announcement and the reminder. One announcement can use bots or apps with different looks.
- **Checked before it fails.** The product asks the platform whether the bot or app is in each group or channel when the
  send is set up or scheduled, and again at send time. Only a definite "no" stops a send and the message names the groups;
  "could not check" never does. A public Slack channel the app has not joined is "could not check", since an app with
  `chat:write.public` can post there.
- **Limits and clean-up.** A bot or app can be limited to audiences. Deleting one shows what goes with it (groups only it
  reaches are removed; past messages stay). Channels can be filtered by the bot that reaches them.
- **Slack events.** Each own app has its own events address and its own signing secret, checked before the body is read;
  an uninstall of one app never affects another.
- **Not changed:** the shared ChannelOps bot and app stay the default, and a customer with one bot sees no new choice.

### 5.6 Line — Deep Link, Same Pattern as Telegram

Essential for customers with partners in Japan, Thailand, Taiwan, and Indonesia.

**Multi-language / localisation (Line, Viber, WhatsApp):**

For platforms where recipients may not read English, the announcement formatter
supports sending the body in multiple languages. Operators can add
a translated version of any announcement:

```
Message language:  [English ▾]  [+ Add Japanese translation]
```

The Japanese variant is sent to channels tagged `[japanese]` or `[ja]`. English
goes to all others. AI can draft the translation from the English source (operator
reviews before sending). This is critical for Line (Japan/Southeast Asia) and
Viber (Eastern Europe) where partner read rates for English-only messages are low.

Platform character limits still apply per language variant.

```
[Add Line group ▶]  →  line.me/R/ti/p/@channelops  →  Add Official Account to group
```

Near-identical to Telegram. Deep link, auto-registration, postback button ack.

**Verified account badge:**
Unverified Line Official Accounts show a grey shield — looks untrustworthy to Line
users. Verified accounts show a green badge and appear in Line search results.

We apply for verified status for our shared account (one-time process). A separate
verified account per customer is not built yet; it is planned for every customer.
The verification status is shown on the channel connection page:

```
Line Official Account:  @ChannelOpsBot  ✓ Verified (green badge)
```

**Regional verification restriction — disclosed at connection:**

Line Official Account verification and API access is available globally, but the
"Verified" green badge status requires Line's regional approval process, which has
historically moved faster for organisations registered in Line's primary markets
(Japan, Taiwan, Thailand, Indonesia). Organisations outside these markets may
experience longer verification timelines or need to apply through a Line Business
Connect partner.

```
ℹ Line setup note for your region:

  Line Messaging API access is available to you immediately.
  Verified account status (green badge) requires Line's regional approval.

  Organisations registered in Japan, Taiwan, Thailand, or Indonesia:
  typically approved within 1–5 business days.

  Organisations outside these markets:
  approval timelines vary. ChannelOps support can assist with Line
  Business Connect partnership applications if needed.

  Unverified accounts can still send and receive messages — partners
  see an unverified badge. For partners in Japan or Taiwan this is
  noticeable and may reduce initial trust.

  [Continue with unverified →]   [Contact support for verification help →]
```

---

### 5.7 Viber — Deep Link, Same Pattern as Telegram

Popular in Eastern Europe and Southeast Asia.

```
[Add Viber group ▶]  →  viber://pa?chatURI=channelops&context=tk_abc123
                      →  Add bot to group  →  Auto-registers
```

Viber Rich Messages with keyboard buttons for ack. Near-identical adapter to Telegram.

**Viber Business pricing:**
Unlike Telegram, Viber Business API messages are not free. Viber charges per message
sent via the Business API (rates vary by country, typically €0.004–€0.015/message).
This cost is **passed through to the customer** as a platform add-on cost — it is NOT
absorbed into the ChannelOps plan price. Customers are shown an estimate before
enabling Viber:

```
ℹ Viber Business messages are billed at cost (approx. €0.004–€0.015/message
  depending on recipient country). Estimated monthly cost based on your partner
  network: ~€12/mo. View Viber's pricing table →
```

Customers who accept the cost proceed to connect. Those who don't can use Telegram
instead (free per message) if their partners are on both platforms.

---

### 5.8 Discord — Full Bot Install (Not Just a Webhook)

**Technical note:** Discord webhooks are one-way — they can POST messages but cannot
receive reaction events or Gateway events. A webhook-only approach silently breaks
acknowledgment and inbound monitoring. ChannelOps uses a **full bot install** with
Gateway intents (`GUILD_MESSAGE_REACTIONS`, `GUILD_MESSAGES`) for all Discord
connections. Reaction polling for ack works because the bot is a real member of the
server, not just a webhook endpoint.

```
[Add Discord server ▶]  →  Discord OAuth (bot scope)  →  Select server + channel  →  Done
```

Bot installed automatically. ✅ reaction polling for ack every 2.5 min (same as Slack).
Inbound message monitoring by polling every 30 seconds, or live through a Gateway connection (below) when it is switched on. Send-only mode (no ack/monitoring needed):
a lightweight webhook is used instead, requires only Manage Webhooks permission.

**Permissions required:**

The person who connects Discord must have **Manage Webhooks** permission in the
server (sufficient for send-only). For ack or monitoring, the bot install requires
a member with **Manage Server** permission to authorise the bot scopes.

If the connecting user doesn't have the required permission:

```
⚠ You need "Manage Server" permission to install the ChannelOps bot.

The server owner needs to either:
  • Grant you Manage Server permission, or
  • Connect ChannelOps themselves.

[Send invite to server owner →]  ← generates a message they can forward
```

The invite link for the server owner is a pre-authenticated URL — the owner clicks
it, approves, and the bot is added under the connecting user's account. The owner
does not need a ChannelOps account.

**Live replies (Gateway):** a small `discord-gateway` process keeps one live connection per bot (the shared bot and each
customer's own bot) and stores replies and confirmation reactions within seconds. Polling stays as a safety net, every 5
minutes for a connection whose live feed is up and every 30 seconds otherwise. It needs Message Content Intent on each bot, and
the shared bot needs Discord's approval for it at 100 servers. The Discord card tells an operator when the live feed has been
down for 10 minutes or Message Content Intent is off. Switched on with `DISCORD_GATEWAY_ENABLED` (ADR 0042).

**Confirm button:** while the live connection is on, a Discord announcement that asks for confirmation also carries a
**Confirm** button (bot connections only; a webhook cannot carry one). A person presses it, sees a private "Thanks, you are
confirmed" within 3 seconds, and ChannelOps records their Discord name in `announcement_confirmations`. The first press marks
the channel confirmed, as the ✅ reaction does; a second press by the same person changes nothing. The announcement page shows
who confirmed. The ✅ reaction and the link keep working. A customer's own bot must leave Interactions Endpoint URL empty.

**Discord shared bot — 100-server limit (important):**

Discord limits unverified bots to 100 servers. ChannelOps uses a shared bot across
all customers. Once the bot exceeds 100 servers, Discord requires the app to go
through its verification process (Discord App Verification).

**ChannelOps must obtain Discord verified app status before launch.** This is a
product-level prerequisite, not a customer-facing feature. Once verified, the shared
bot can join unlimited servers.

For customers: the 100-server limit is invisible to them in normal operation. If the
bot fails to join a new Discord server due to an unresolved verification state, the
connection returns a clear error:

```
⚠ Discord connection temporarily unavailable.
  We're resolving a platform issue — usually fixed within 24 hours.
  [Get notified when resolved →]
```

Per-customer Discord bots (own app, own branding) are not built yet; planned for every customer.

**Discord webhook URL security:**

Discord webhook URLs are sensitive — anyone with the URL can post to that channel.
They are stored encrypted at rest and never displayed in cleartext in logs or the UI.

```
Settings → Channels → Discord server → #partner-alerts

  Webhook:  discord-webhook/••••••••••••••••••••hX2p4
                              ← truncated; last 5 chars shown

  [Regenerate webhook →]   ← invalidates old URL; requires Owner auth
  [Show full URL →]        ← requires Owner re-authentication (password or MFA)
```

---

### 5.9 Mattermost & Rocket.Chat — Self-Hosted Platforms

For enterprise customers who cannot use SaaS messaging tools.

**Mattermost connection flow:**

```
[Add Mattermost server ▶]

Server URL:  [ https://chat.acmecorp.com  ]

Can't get the bot token yourself?
  ○ I'm the Mattermost admin — show me how  →  step-by-step screenshots
  ○ I need IT to do this  →  [Send IT request email →]  same request-install flow as Slack

Bot token:   [                            ]
[Connect →]
Server version: 8.1.3 ✓ Compatible
```

**Rocket.Chat connection flow (identical pattern):**

```
[Add Rocket.Chat server ▶]

Server URL:  [ https://chat.acmecorp.com  ]

Can't get the bot token yourself?
  ○ I'm the Rocket.Chat admin — show me how  →  step-by-step screenshots
  ○ I need IT to do this  →  [Send IT request email →]

Bot token:   [                            ]
[Connect →]
Server version: 6.4.1 ✓ Compatible
```

**Version check at connection time (both platforms):**
We detect the server version and warn immediately if incompatible:

```
⚠ Your Mattermost server is version 5.38.
  ChannelOps requires version 7.0 or higher.
  Please ask your IT team to upgrade before connecting.
```

Mattermost minimum: 7.0. Rocket.Chat minimum: 6.0.

**Inbound monitoring behind a firewall (both platforms):**

Self-hosted instances are typically behind a corporate firewall. Our scheduler
cannot reach their internal server to poll for messages. But the server CAN reach
us via outgoing webhooks.

```
Mattermost — Inbound monitoring setup:

ChannelOps cannot reach your internal server directly.
Use an outgoing webhook instead — your server pushes new messages to us.

Step 1: Mattermost Admin Console → Integrations → Outgoing Webhooks
Step 2: Add webhook URL: https://api.channelops.io/webhooks/mattermost
Step 3: Select channels to monitor
Step 4: [Verify →]  ← we send a test message to confirm it works
```

```
Rocket.Chat — Inbound monitoring setup:

Step 1: Rocket.Chat Admin Panel → Integrations → Outgoing WebHooks
Step 2: Add webhook URL: https://api.channelops.io/webhooks/rocketchat
Step 3: Select rooms to monitor
Step 4: [Verify →]
```

This is firewall-safe: outbound HTTPS from their server to our API is almost
always allowed. Inbound connections are not needed.

**Heavily locked-down environments — IP allowlisting:**

In some environments even outbound HTTPS is blocked by IP, not just by port. We
publish a static IP range for our webhook receiver endpoint. IT teams can add it to
their firewall allowlist once.

```
Firewall too restrictive for outgoing webhooks?

Our webhook receiver IP range: [Published in docs at channelops.io/ip-ranges]
Ask your IT team to allowlist outbound HTTPS to this range.

[Copy IP range]   [Send IT request →]
```

The IT request email includes the specific IP range, the port (443), and the
domain (`api.channelops.io`) — everything the network team needs without
asking them to read our docs.

---

### 5.10 Email — Universal Fallback Channel

Every partner has email. Email ensures no partner is unreachable.

**Connection flow:**

```
[Add email list ▶]

List name:     [ EMEA Partners Newsletter    ]
From address:  announcements@acmecorp.channelops.io  (shared sender)
               announcements@acmecorp.com             (custom domain, every customer)

Add recipients:
  [john@partner1.com   ] [Add]
  or [Upload CSV]  or  [Sync from CRM →]

[Save list →]
```

**Email subject line:**
Every announcement has a title. The subject is auto-set to that title. For reminders:
`"[Acme Corp] Action required by Fri 14 Nov — v3.2 SDK upgrade"` — generated from
the reminder config. Operators can override the subject before sending.

#### 5.10.1 Custom Domain — SPF/DKIM/DMARC Guided Setup

Without proper DNS records, email from a custom domain lands in spam. We walk the
customer through the setup with live DNS verification:

```
Set up your sending domain: acmecorp.com

Step 1: Add these DNS records (takes 5 minutes, changes take ~30 min to propagate)

  TXT  @         "v=spf1 include:sendgrid.net ~all"        ✓ Detected
  CNAME s1._domainkey  s1.domainkey.channelops.sendgrid.net  ⏳ Not yet detected
  CNAME s2._domainkey  s2.domainkey.channelops.sendgrid.net  ⏳ Not yet detected
  TXT  _dmarc    "v=DMARC1; p=quarantine; rua=mailto:dmarc@channelops.io"  ✓ Detected

[Check again →]   ← polls DNS, auto-advances when all four are detected
```

All four records must be green before custom domain sends are enabled. We recheck
automatically every 5 minutes and email the customer when the domain is fully
verified — they don't need to stay on the page.

#### 5.10.2 Bounce Management

Hard bounces (address doesn't exist) and soft bounces (mailbox full, temporarily
unavailable) are handled automatically:

- **Hard bounce:** Address is auto-removed from all lists and flagged in the dashboard.
  Customer is notified: "3 addresses hard-bounced and were removed — review them."
- **Soft bounce:** Retried twice (1h apart). If still bouncing after 3 attempts,
  flagged as "possibly unreachable" — not auto-removed, customer decides.

Email list health is visible on the channel card:

```
EMEA Partners (Email)   47 active  |  2 bounced  |  1 unsubscribed
```

#### 5.10.3 Unsubscribe — Legal Requirement

Every email sent through ChannelOps includes a mandatory unsubscribe link in the
footer. This is required by CAN-SPAM (US), GDPR (EU), CASL (Canada), and most
other jurisdictions.

```
────────────────────────────────────────────────────
You are receiving this because you are a registered partner of Acme Corp.
Unsubscribe · View in browser
────────────────────────────────────────────────────
```

When a recipient unsubscribes:
- Removed from ALL lists for this organisation (not just the one they were on)
- Added to org-level suppression list — never emailed again, even if re-added to a list
- Customer sees: "1 new unsubscribe — sarah@partner2.com is suppressed across all lists"

Customers add a consent acknowledgment when importing addresses:
"By adding these email addresses, you confirm you have obtained the necessary
permission to contact these recipients."

#### 5.10.3a Protecting Deliverability (ADR 0041)

One customer's bad list can damage the sending domain every customer shares, so email sending is limited and watched:

- **Block list.** An address that hard-bounced, complained, unsubscribed or soft-bounced three times in 7 days is never
  mailed again by any send. Events from the provider apply once each, and every email carries a signed one-click unsubscribe.
- **Daily limit per sending domain.** It starts at 200 a day and grows by a factor of 2 for each day the domain sends, up to
  a most that staff set; staff can set a different number for one organisation. Mail over the limit is held with a plain note
  and goes out the next day. Test sends are never limited.
- **Watching and pausing.** A job runs hourly. Over the last 7 days, once at least 100 emails went out, a bounce rate of 2%
  or a spam-report rate of 0.1% raises an alert (admin banner, the Email deliverability page, an email to staff addresses). At
  5% or 0.3% the organisation's email is paused automatically; its mail is held with a plain note until staff resume it.
  Staff can pause and resume by hand; a resumed organisation is not paused again while its alert is open, and the alert clears when the rate recovers. Every number, the automatic-pause switch and the alert recipients are staff settings
  (audited), seeded by migration.
- **Consent.** Adding email contacts, typed or imported, needs a tick that the people expect to hear from the organisation;
  who ticked and when is kept on the contact.
- **Domain readiness.** The Email domains screen lists signing, return address, SPF and DMARC in plain words, with the DMARC
  record to add. A warning never stops sending.
- **Owner steps.** DNS for the platform's sending domain, SES production access and quota, Google Postmaster Tools and
  warm-up are in `deploy/ses/README.md`.

#### 5.10.4 Global Partner Suppression List

Beyond email unsubscribes, any partner can request removal from all communication
across all platforms. The suppression list works across every channel type:

```
Partner suppression — sarah@partner2.com

Platforms suppressed:
  ✓ Email (all lists)
  Add WhatsApp number: [+44 7700 900001  ] [Suppress →]
  Add Telegram user:   [@sarahpartner    ] [Suppress →]
```

If a suppressed partner is in a group that receives an announcement, the message is
still sent to the group — we cannot control who reads a group message. But 1:1
reminder messages are blocked for suppressed partners.

---

### 5.11 SMS — Urgent Reach

Time-critical alerts only. Not for rich content or monitoring.

#### SMS Credits

SMS runs on a separate credit system, independent of the seat plan.
Credits are purchased in blocks and cover two things:

1. **Number reservation** — a dedicated Twilio long code provisioned exclusively
   for the customer's org. Charged upfront in credits for the chosen duration.
2. **Message sends** — each outbound SMS burns 1 credit.

Credits never expire. The number does — on the date chosen at activation.

**Credit pricing (indicative):**

| Block       | Credits | Approx. value |
|-------------|---------|---------------|
| Small       | 500     | $5            |
| Standard    | 2,000   | $18           |
| Large       | 5,000   | $40           |
| Volume      | 15,000  | $100          |

**Number reservation cost (deducted from credits at activation):**

| Duration   | Credits | Notes                        |
|------------|---------|------------------------------|
| 3 months   | 45      | ~$0.50/mo equivalent         |
| 6 months   | 80      | ~$0.44/mo equivalent         |
| 12 months  | 150     | ~$0.41/mo equivalent ← default |

#### Activation flow

When the customer first enables SMS, they choose a number duration and confirm
the credit cost before any number is provisioned:

```
Activate SMS
────────────────────────────────────────────────────
You'll get a dedicated phone number for your org.
Partners will see: [Acme Corp] Your message here.

Reserve your number for:
  ○ 3 months   — 45 credits
  ○ 6 months   — 80 credits
  ● 12 months  — 150 credits  ← Best value

Your number will be released on 1 Nov 2027.
After that date you can reactivate with a new number.

Credits remaining: 2,000
After activation:  1,850 credits

[Activate SMS →]
```

The number is provisioned instantly after confirmation. Credits are deducted
immediately. No monthly billing, no recurring charges.

**Number expiry:**
When the reservation period ends, the number is released automatically with no
grace period and no hold. The customer can reactivate at any time — they will
receive a new number. Recipients who relied on the old number for identification
will see a different number after reactivation. This is communicated clearly
at activation and again in a reminder email 30 days before expiry.

**Renewal:**
Before the number expires, the customer can extend it from the SMS settings page.
Extension costs the same credit rate as the original activation. Renewal credits
are deducted at the time of renewal, not monthly.

```
Your SMS number expires in 30 days (1 Nov 2027).
────────────────────────────────────────────────────
Extend to keep +1 (415) 555-0192:
  ○ 3 months   — 45 credits
  ○ 6 months   — 80 credits
  ● 12 months  — 150 credits

Credits remaining: 800

[Extend number →]   [Let it expire]
```

If the customer lets the number expire and later reactivates, the flow is
identical to first activation — new number, new duration, same credit cost.

#### Connection flow (after SMS is activated)

```
[Add SMS list ▶]

List name:     [ Emergency Contacts      ]
Sender:        +1 (415) 555-0192  (your dedicated number)
               Expires: 1 Nov 2027

Recipients:    [+44 7700 900000    ] [Add]
               or [Upload CSV]

SMS credits remaining: 1,850   [Buy more →]

[Save list →]
```

#### US 10DLC registration (A2P compliance)

US carriers require all business SMS senders to register with The Campaign
Registry (TCR) before messages can be delivered reliably. Without registration,
messages are blocked by major carriers.

On activation, we register the customer's dedicated number under a shared
ChannelOps A2P brand. This covers the customer without requiring them to
complete their own TCR application. Registration takes 1–2 business days.

```
SMS — Pending US carrier registration
────────────────────────────────────────────────────
We're registering your number with US carriers (required by law).
This takes 1–2 business days.

✓ You can use SMS for international numbers immediately.
⏳ US numbers will be enabled once registration is approved.

We'll email you when US SMS is live.
```

#### Alphanumeric sender ID (non-US only)

In supported countries (UK, EU, Australia, Canada, Singapore), customers can
display a text name instead of a phone number — e.g. "AcmeCorp" instead of
`+44 7700 900000`. This is toggled per-list in the SMS settings. Not available
in the US (US carriers do not support alphanumeric sender ID for A2P traffic).
Alphanumeric sender IDs do not support inbound replies.

#### STOP compliance

Every first SMS to a new number includes "Reply STOP to opt out." Twilio handles
inbound STOP automatically — the number is suppressed and never messaged again.
The list health shows: "47 active | 2 opted out."

#### Org name enforcement

SMS messages ALWAYS begin with `[Org Name]` — enforced by the formatter, not
optional. Partners must know who is texting them. A message without this looks
like spam.

#### International deliverability

```
ℹ International SMS delivery varies by country.
  High reliability: UK, EU, Australia, Canada, Singapore
  Variable:         Southeast Asia, Latin America
  Restricted:       China (WhatsApp or WeChat recommended instead)
```

---

### 5.12 Channels the Customer Does Not Own

**Case A — Customer has admin rights:** Standard flow, nothing changes.

**Case B — Customer is member only:** The **Invite Admin flow**.

```
Share this with the group admin:
  channelops.io/invite/tk_abc123

[Copy message]  [Copy link]  [Send by email]
```

**Invite page URL and branding — what the external admin sees:**

The default invite page URL (`channelops.io/invite/...`) shows the ChannelOps domain
and includes "Powered by ChannelOps" in the footer. For most customers this is fine
— the page prominently shows the customer's logo and name.

For customers who need more brand control:

| Option           | Invite page URL                     | ChannelOps branding                     |
| ---------------- | ----------------------------------- | --------------------------------------- |
| Default          | `channelops.io/invite/...`          | "Powered by ChannelOps" in footer       |
| Company subdomain | `acmecorp.channelops.io/invite/...` | "Powered by ChannelOps" in small footer |
| Custom domain    | `connect.acmecorp.com/invite/...`   | No ChannelOps mention (white-label)     |

> **Current behaviour:** invite emails link to the platform address on every plan, read from the
> `WEB_APP_URL` setting (so a change of domain is one setting). Company subdomains and custom
> domains are not used for invite links; the alternative addresses in this table, and in the plan
> matrix in section 5.5.8, are not built.
>
> Invite email is sent from the company's own verified email domain when it has one, and
> otherwise from the shared platform address (`EMAIL_FROM`), on every plan. The per-company
> sender subdomains (`noreply@acmecorp.channelops.io`) shown elsewhere in this document are not built.

The company subdomain is configured in Settings → Branding → Custom subdomain. Activates in
under 1 hour — no DNS changes required (we handle the CNAME). A custom domain uses the
customer's own domain with a CNAME record we generate. Both are open to every customer once built.

**Two invite page variants — honesty about capabilities:**

The current invite page says "They cannot read your messages or see group members."
This is only true for send-only channels. For monitored channels, it is false.

Two variants are generated automatically based on the channel's `monitor` setting:

**Send-only invite page:**
```
[Acme Corp logo]  Acme Corp wants to add their announcement bot.

✓ It can post announcements to this group.
✗ It cannot read messages in this group.
✗ It cannot see group member profiles.

[Add @ChannelOpsBot →]
```

**Monitor-enabled invite page:**
```
[Acme Corp logo]  Acme Corp wants to add their monitoring bot.

✓ It can post announcements to this group.
✓ It reads messages to detect questions needing a response.
✗ It cannot see group member profiles.

Questions about this? Contact: comms@acmecorp.com

[Add @ChannelOpsBot →]   [Decline]
```

The customer chooses which to use when creating the invite. We do not auto-approve
monitoring without the external admin being informed.

**Invite decline — tracking and notification:**

When an external admin clicks "Decline" on the invite page:
- The operator is notified immediately: "BlockPartners Ltd declined your invite for
  their Telegram group. You may want to reach out directly."
- The invite status in the dashboard changes to "Declined" with a timestamp
- The invite link is invalidated (a new one can be generated if needed)
- A follow-up prompt: "Would you like to send a new invite or reach out another way?"

Declines are important signals. An ignored invite might just be lost in email;
a decline is a deliberate choice that the operator needs to know about.

**"Who is the admin?"**

After the bot joins as a member (pre-invite), it detects admins via platform API:

```
Admins detected:  @johndoe  @janedoe
[Send invite to @johndoe →]  [Copy and send manually]
```

**Per platform:**

| Platform    | Admin action                     | Time   |
| ----------- | -------------------------------- | ------ |
| Telegram    | Deep link → add bot              | 30 sec |
| WhatsApp    | Save number → add to group       | 2 min  |
| Teams       | "Install app" OAuth              | 1 min  |
| Slack       | "Add to Slack" OAuth             | 1 min  |
| Google Chat | "Add to Space" OAuth             | 1 min  |
| Discord     | Bot invite URL                   | 30 sec |
| Line        | Deep link → add Official Account | 30 sec |
| Viber       | Deep link → add bot              | 30 sec |
| Mattermost  | Admin adds bot token             | 2 min  |

---

### 5.13 Channel Health — Detecting Disconnected Connections

```
Channels dashboard
────────────────────────────────────────────────────────
#partners-emea (Slack)      ✓ Connected     Last send: 2h ago
Partners Group (WhatsApp)   ✓ Connected     Last send: 1d ago
#updates (Teams)            ⚠ Token expired Expired 3h ago  [Reconnect →]
EMEA Partners (Email)       ✓ Connected     2 bounced       [Review →]
Emergency SMS               ✓ Connected     2 opted out     [Review →]
```

Disconnection triggers: email to Owner/Admin + skip in scheduled sends (reported,
not silently dropped).

**Escalation when a disconnection affects a recent send:**

Standard disconnection notification is an email to the Owner. If the disconnected
channel had an announcement sent within the past 72 hours, the notification is
escalated:

```
Subject: ⚠ Action needed — Teams channel disconnected (sent 2 days ago)

  #updates (Teams) — FastCo workspace — disconnected 2 days ago.

  Your announcement "SDK v4 Upgrade" sent on 12 Nov may not have
  reached FastCo via Teams. Check the delivery log to confirm.

  [Check delivery log →]   [Reconnect Teams →]
```

The dashboard also shows a banner for channels that disconnected since the last
send — not just disconnected channels in general:

```
⚠ 1 channel disconnected after your last announcement.
  #updates (Teams — FastCo)   [Review delivery →]   [Reconnect →]
```

**Reconnect UX — full specification:**

When an operator clicks [Reconnect →], they see what is preserved before proceeding:

```
Reconnect Teams — FastCo workspace

  Your connection expired. This happens when a Teams admin removes the app
  or the token times out. Reconnecting takes about 1 minute.

  What is preserved:
  ✓ All channel assignments and tags
  ✓ Partner groupings (FastCo)
  ✓ Monitoring settings and routing rules
  ✓ Delivery history and ack records

  Only the authorisation token is refreshed. Nothing else changes.

  [Reconnect now →]   [Cancel]
```

After reconnect completes, the system verifies all previously known channels are
still accessible. If any channel is gone (deleted, bot removed, renamed):

```
✓ Teams reconnected. 7 of 8 channels restored.

⚠ 1 channel could not be restored:
  #old-partners (FastCo Teams) — channel no longer exists or bot was removed.
  [Remove from ChannelOps →]   [Keep as disconnected — I'll fix it later]
```

---

### 5.14 Partner as a First-Class Entity

As customers grow to 75–250 channels, individual channel management breaks down.
A customer typically manages 20–50 distinct *partners*, each with 2–5 channels
across platforms. Without grouping, the channel list is unmanageable.

**Partner entity:**

```
Partners
─────────────────────────────────────────────────────
Acme Corp
  #acme-updates (Slack)    ✓ Connected
  Acme Telegram Group      ✓ Connected
  acme@acmecorp.com (Email) ✓ Connected

BlockPartners Ltd
  #block-partners (Slack)  ✓ Connected
  BlockPartners WA Group   ⚠ Disconnected  [Reconnect →]

[+ Add partner]
```

**Creating a partner:**
When a customer adds channels, they can optionally assign them to a named partner.
Auto-detection: if multiple channels share the same domain (email address, status
page URL), we suggest grouping them: "These 3 channels appear to belong to Acme Corp.
Group them as a partner? [Yes →]"

**Sending to a partner:**
In the announcement composer's "Send to" picker, customers can target by partner:
`Send to: Acme Corp` → delivers to all of Acme Corp's connected channels automatically.

**Partner health:**
The partner view shows the health of all channels in aggregate:
- All connected → green
- Any disconnected → amber warning
- All disconnected → red, email to Owner

**Partner activity indicators:**

Beyond connection health, the partner view shows engagement activity per channel.
This tells the operator whether partners are actually active, not just technically reachable:

```
Partners → FastCo

  Telegram group:   ✓ Connected  · Last partner activity: 3 days ago (2 messages)
  Slack channel:    ✓ Connected  · Last partner activity: 47 days ago  ⚠ Possibly inactive
  Email:            ✓ Connected  · No replies in 90 days               ⚠ Check deliverability

  [Send a check-in to FastCo →]   ← prompts operator to send a one-off message
```

Activity is derived from monitoring data (where monitoring is on) or from ack
records and delivery timestamps (where monitoring is off). Channels with no
activity in 60+ days show an amber indicator. Channels with no activity in 90+ days
show a red indicator and a "check deliverability" or "is this channel still active?"
prompt. These are advisory — operators decide what to do, nothing is suppressed
automatically.

**Partner-level suppression:**
Suppressing a partner (e.g. they've left your ecosystem) suppresses all their channels
in one action — not channel by channel.

**Partner offboarding — removing the bot after suppression:**

When a partner is suppressed, the bot remains in their Telegram groups and WhatsApp
groups as a member — it just stops posting. This is technically correct but
operationally confusing: the bot is a silent ghost.

On partner suppression, we prompt:

```
Partner "BlockPartners Ltd" has been suppressed across all channels.

The bot is still a member of 2 groups:
  • BlockPartners Telegram Group
  • BlockPartners WA Group

Remove the bot from these groups? (recommended)

[Remove bot from all groups →]   [Leave in groups (silent)]
```

"Remove bot" sends a leave command to each group. For WhatsApp, we send a farewell
message before leaving (WhatsApp requires a message to leave gracefully; we send
a system-generated "This announcement channel has been closed" message). For
Telegram, the bot leaves silently.

If the operator later un-suppresses the partner, they must re-add the bot using the
standard Invite Admin flow.

**DB addition:**
```sql
CREATE TABLE partners (
  id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id   UUID NOT NULL REFERENCES orgs(id),
  name     TEXT NOT NULL,
  meta     JSONB  -- website, notes, tags
);

ALTER TABLE targets ADD COLUMN partner_id UUID REFERENCES partners(id);
```

---

### 5.15 What Recipients Need to Do — The Other Side

A common question from first-time operators: **"What do I tell my partners they need to do?"**

The answer is mostly nothing — for chat platforms the bot joins an existing group and
recipients are already there. The exception is WhatsApp.

| Platform           | Recipient action required                            | When     |
| ------------------ | ---------------------------------------------------- | -------- |
| Slack              | Nothing — already in the channel                     | —        |
| Teams              | Nothing — already in the channel                     | —        |
| Google Chat        | Nothing — already in the Space                       | —        |
| Telegram           | Nothing — already in the group                       | —        |
| Discord            | Nothing — already in the server                      | —        |
| Line               | Nothing — already in the group                       | —        |
| Viber              | Nothing — already in the group                       | —        |
| Mattermost         | Nothing — already in the channel                     | —        |
| Email              | Nothing — they receive email. Reply STOP to opt out  | —        |
| SMS                | Nothing — they receive texts. Reply STOP to opt out  | —        |
| WhatsApp group     | **Group admin adds the bot number to the group**     | One-time |
| WhatsApp broadcast | **Each recipient saves the bot number as a contact** | One-time |

**The save-our-number kit (WhatsApp broadcast only)**

After WhatsApp goes live, ChannelOps generates a ready-to-forward message the
operator shares with their partners exactly once:

```
Share with your partners:
──────────────────────────────────────────────────────────
Hi,

We're using a new tool to keep you updated. Please save
our contact so our messages reach you reliably.

One tap:  [Save Acme Corp contact]
          ← opens WhatsApp, pre-fills number + name as a contact

After saving, you'll get a short welcome message confirming everything is set up.
──────────────────────────────────────────────────────────

[Copy message]   [Share via email]   [Share via Telegram]   [Download as PDF]
```

The link is a `wa.me` URL with the number and org name pre-filled. One tap on a
phone saves the contact — no typing required from the recipient.

After a partner saves the number and sends any message (even "Hi"), their session
is active and they receive full-content messages from that point forward.

**The add-bot-to-group kit (WhatsApp group only)**

```
Share with your group admin:
──────────────────────────────────────────────────────────
Hi [Admin Name],

We'd like to add our announcement bot to [Group Name] so
we can keep the group updated directly.

The bot posts updates only. It doesn't read messages or
see member profiles.

One tap to add:  [Add bot to group]
                 ← opens WhatsApp with a message to the admin
                    who then adds the bot number to the group

Takes about 30 seconds. Any questions? Reply to this message.
──────────────────────────────────────────────────────────

[Copy message]   [Share via email]   [Share via WhatsApp]
```

Operators can edit this message before sharing. It arrives from the operator, not
from ChannelOps — the partner relationship is preserved.

**The add-Official-Account kit (Line groups)**

Line groups require the group admin to add the Official Account via a deep link.
ChannelOps generates a ready-to-forward message:

```
Share with your Line group admin:
──────────────────────────────────────────────────────────
Hi [Admin Name],

We'd like to add our announcement bot to [Group Name] to
keep the group updated directly.

One tap to add:  [Add to our Line group]
                 ← opens Line and adds the Official Account to the group

Takes about 30 seconds. Any questions? Reply here.
──────────────────────────────────────────────────────────

[Copy message]   [Share via email]   [Share via Line DM]
```

**In-product partner instructions page**

After connecting any platform, the dashboard shows a "What to tell your partners"
card specific to that platform. Operators can copy it or dismiss it once they've
shared it. It never appears again after dismissal.

---

### 5.16 Partner-Facing Portal — Lightweight Self-Service for Partners

Larger customers have partners who want to see their own status without emailing
the ops team: "Did you send us anything this week?", "What do we still need to
confirm?", "What's the current service status?". A read-only partner view handles
this without exposing the operator's full dashboard.

**What the partner portal is:**

A token-gated, read-only web page per partner organisation. The operator shares a
link with each partner — the link is specific to that partner and shows only
information relevant to them.

```
channelops.io/partners/acmecorp/tk_abc123

┌─────────────────────────────────────────────────────────┐
│  [Org Logo]  Partner Portal — Acme Corp                 │
│  Managed by: TechPartners Ltd                           │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  Recent Announcements                                   │
│  ─────────────────────────────────────────────────────  │
│  SDK v4 Upgrade Notice          12 Nov  ✅ Confirmed    │
│  Scheduled Maintenance 18 Nov   10 Nov  ⏳ Pending      │
│  Service Impact Resolved         8 Nov  ─               │
│                                                         │
│  [View all →]                                           │
│                                                         │
│  Action Required                                        │
│  ─────────────────────────────────────────────────────  │
│  ⚠ "Scheduled Maintenance 18 Nov"                       │
│     Please confirm you have read this notice.           │
│     Due: Friday 18 Nov at 5pm                           │
│     [Confirm ✓]   [Need more time]                      │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

Partners can acknowledge directly from the portal — the same as clicking the
button in their Slack or Telegram channel. Confirming here marks the partner
as done across all channels.

**What partners can see:**

| Item                                  | Visible                                      |
| ------------------------------------- | -------------------------------------------- |
| Announcements sent to their channels  | Yes — titles and send dates                  |
| Announcement body                     | Yes — rendered plaintext (no internal notes) |
| Their own acknowledgment status       | Yes                                          |
| Other partners' acknowledgment status | No                                           |
| Operator's internal delivery logs     | No                                           |
| Number of channels they're on         | No                                           |
| Routing rules or monitoring config    | No                                           |

**Generating the portal link:**

```
Partners → Acme Corp → [Partner Portal]

  Partner portal:   channelops.io/partners/acmecorp/tk_abc123

  [Copy link]   [Send by email →]   [Regenerate link]
```

The link is persistent — the same URL works until the operator regenerates it.
Partners can bookmark it. The operator can regenerate if the link is shared
too widely or the partner relationship changes.

**Authentication model:**

The portal uses a long-lived signed token in the URL — no password, no account.
Partners access it like a shareable document link. For high-security customers,
the portal can require an email verification OTP before viewing:

```
Settings → Partners → Portal security

  ○ Link-only access (token in URL — no login required)
  ● Email-verified access  — partner receives a 6-digit OTP to their registered
    email before portal is displayed. Token still required.
```

**Partner channel preferences — self-service opt-down:**

Partners who receive the same announcement across multiple channels (Telegram group
and email, for example) can pause individual channels directly from the portal.
This reduces the "I keep getting duplicate messages" frustration without requiring
operator intervention:

```
Partner Portal — FastCo — Channel Preferences

  We can reach you on the following channels:

  ☑ Telegram — FastCo Partners Group     [★ Preferred]
  ☐ Email    — partners@fastco.com        Paused by you on 14 Nov

  Pausing a channel means you'll still receive all messages on your
  preferred channel. You can re-enable at any time.

  [Save preferences →]
```

When a partner changes a preference, the operator is notified immediately:

```
Notification to operator:

  FastCo has paused the email channel from their partner portal.
  They have marked Telegram as preferred.

  [Review →]   [Re-enable email for FastCo →]   [Leave as-is]
```

The operator can always override a partner's preference — for example, if a legal
notice must go to the email address regardless of partner preference. The override
is recorded in the audit log.

**Portal availability:**

Available to every customer. Individual announcement links (public read-only view of a
single announcement) are a lighter alternative to the full partner portal.

**DB addition:**

```sql
CREATE TABLE partner_portal_tokens (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     UUID NOT NULL REFERENCES orgs(id),
  partner_id UUID NOT NULL REFERENCES partners(id) UNIQUE,
  token      TEXT NOT NULL UNIQUE,  -- long-lived signed token
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  rotated_at TIMESTAMPTZ
);
```

---

## 6. Smart Defaults — Confirm, Don't Configure

### 6.1 Auto-Tagging from Channel Names

```
Imported channels — review suggested tags:

#partners-emea (Slack)       [partners] [emea]   ✓ Confirm  ✏ Edit
Partners Group (WhatsApp)    [partners] [emea]   ✓ Confirm  ✏ Edit
#resellers-apac (Teams)      [resellers] [apac]  ✓ Confirm  ✏ Edit
EMEA Newsletter (Email)      [partners] [emea]   ✓ Confirm  ✏ Edit

[Confirm all →]
```

Auto-tagger runs async for large imports. Customer can send while it processes.

### 6.2 Status Page Auto-Detection

```
Partner domain: [ acmecorp.com ]
Detected: Statuspage.io at status.acmecorp.com  ✓ Connected
[Save monitor →]
```

No status page? **Partner Check-in** instead: weekly automated message with Yes/No
button. No technical setup from either side.

### 6.3 Routing Rules

```
Where does your team handle support today?
○ Slack  ○ Linear  ○ PagerDuty  ○ Not sure
```

One click. Routing pre-configured. Changeable later.

### 6.4 Announcement Templates

Operators sending recurring messages — monthly maintenance windows, weekly status
updates, quarterly upgrade reminders — should not rewrite from scratch each time.
Templates are saved announcements that can be duplicated, personalised, and sent.

**Saving a template:**

Any announcement in any state (draft, sent, cancelled) can be saved as a template:

```
Announcements → [Nov upgrade announcement] → [⋯ More] → [Save as template]

  Template name:   [SDK Upgrade — Standard Notice         ]
  Category:        [Maintenance Window ▾]
  Description:     [Used for quarterly SDK upgrade cycles  ]

  [Save template]
```

**Using a template:**

```
Announcements → [+ New] → [Start from template]

  All templates                            My templates   Shared

  🔧 Maintenance Window
    SDK Upgrade — Standard Notice          Saved 3 Nov    [Use →]
    Scheduled Downtime Notice              Saved 1 Sep    [Use →]

  📢 Product Update
    Release Notes — Standard Format       Saved 12 Aug    [Use →]

  ⚠️ Action Required
    Partner Action Needed                  Saved 5 Jul    [Use →]

  🚨 Incident Notice
    Service Impact — Ongoing               Saved 2 Jul    [Use →]

  📅 Upcoming Deadline
    Deadline Reminder — 48h Notice         Saved 8 Jun    [Use →]

  ✅ All Clear
    Incident Resolved                      Saved 8 Jun    [Use →]
```

Clicking "Use" opens the composer pre-filled with the template content and
platform variants already rendered. The operator edits the specifics (dates,
version numbers, partner names) and tests before sending. All edits are to the
new announcement — the template is never modified.

**Built-in templates (pre-loaded for every new account):**

ChannelOps ships a starter library of 7 category-specific templates written
in plain, professional English. Each includes a source Markdown draft with
placeholder markers:

```
🔧 Maintenance Window — Standard

[PRODUCT/SERVICE NAME] Scheduled Maintenance — [DATE]

We will be performing scheduled maintenance on [DATE] between [START TIME]
and [END TIME] [TIMEZONE].

During this window, [AFFECTED SERVICES] may be temporarily unavailable.

What you need to do: [ACTION REQUIRED / No action required — we'll handle
everything]

We'll send an update when maintenance is complete.

Contact us if you have questions: [CONTACT]
```

Placeholders are highlighted in the composer. The "Improve ✦" AI button can
fill them intelligently if the operator describes the context in a prompt.

**Template sharing:**

Templates are scoped to the org by default. Operators with the Editor role can
create templates visible only to them ("My templates"). Admins can publish to
the whole org ("Shared"). There is no cross-org template marketplace in v1 —
that is a Phase 4 feature.

**Template versioning:**

When a shared template is edited, the previous version is preserved. Operators
who used the old version to create announcements are not affected — their
announcements are snapshots, not live references to the template.

---

### 6.5 Non-Technical User Guarantees

Every customer-facing touchpoint is written and designed assuming zero technical background.

**No jargon in the UI. Ever.**

| What it means         | What we say instead                                 |
| --------------------- | --------------------------------------------------- |
| OAuth                 | "Connect your account" / "Sign in to Slack"         |
| Bot token             | Never shown to non-admin users; handled by IT flow  |
| 10DLC registration    | "US carrier approval"                               |
| Pre-approved template | "First-contact message" (in delivery log)           |
| SPF / DKIM / DMARC    | "Email authentication records"                      |
| Webhook               | "Automatic sync" / "Send to IT" generates the setup |

**Every error has a plain-language explanation and a next action.**

```
✗ We couldn't send to #partners-emea

  What happened: The Slack connection was revoked.
  This usually means a Slack admin removed the app.

  What to do:   [Reconnect Slack →]
                Your channels and settings are saved — just reconnect.
```

Never: "Error 403: missing_scope". Always: what happened + what to do.

**Technical setup steps always have a "Send to IT" escape hatch.**

```
DNS records needed for acmecorp.com

Add these 4 records in your domain registrar
(usually the company that registered your domain — e.g. GoDaddy, Namecheap, Cloudflare).

Not sure how? [Send setup instructions to IT →]
  → Generates a complete email with every record pre-filled, a link to the
    registrar's help page, and a verification link for when it's done.
  → Your IT person doesn't need a ChannelOps account.
```

**First login is never an empty dashboard.**

The zero-state onboarding has four steps, not three. Step 1 was previously one
step but was two actions conflated together — connecting a platform and adding a
specific group or channel are different things. Both must complete before the
operator has anything to test or send to.

```
Welcome to ChannelOps — let's send your first announcement.

  Step 1a  ○  Connect a platform
  Step 1b  ○  Add your first group or channel     (unlocks after 1a)
  Step 2   ○  Send a test message                 (unlocks after 1b)
  Step 3   ○  Send to your real channels          (unlocks after 2)

[Skip to dashboard →]  ← always available, not the primary action
```

**Step 1a — Connect a platform:**

```
Which platform do your partners use?

  [Telegram]   [Slack]   [Discord]   [WhatsApp]   [Email]
  [Teams]      [SMS]     [Line]      [Viber]       [Other →]

  Not sure? Most partners already use Telegram or Slack.
  Telegram takes 2 minutes. Slack takes 5 minutes.
  [Help me choose →]
```

Clicking a platform opens its connection flow (OAuth, bot token, or API key).
When it completes, Step 1a is ticked. The UI immediately advances to Step 1b
without the operator having to navigate anywhere.

**Step 1b — Add your first group or channel:**

This step opens automatically as soon as Step 1a completes. The operator does
not land on a settings page or a blank channel list — they land here:

```
✓  Telegram connected.

Now add the first group that will receive announcements.

  How to add a Telegram group:

  1. Open the Telegram group on your phone or desktop.
  2. Send this link in the group chat:

     t.me/ChannelOpsBot?start=add_abc123xyz    [Copy →]

  3. ChannelOps will detect the group automatically:

     ┌──────────────────────────────────────────────────┐
     │  ⏳ Waiting for group detection...               │
     │                                                  │
     │  ✓ Detected: FastCo Partners Group               │
     │    ID: -1001234567890                            │
     └──────────────────────────────────────────────────┘

  Partner (optional):    [FastCo ▾]   or   [+ Create "FastCo" →]
  Tags (optional):       [partners ×]

  [Add this channel →]   [Add another group first →]
```

Per-platform Step 1b variants — what the operator sees after each platform connects:

| Platform         | Step 1b prompt                                               | How the channel is identified                             |
| ---------------- | ------------------------------------------------------------ | --------------------------------------------------------- |
| **Telegram**     | "Send this link in the group — we'll detect it automatically" | Bot-detection link; chat\_id auto-captured                |
| **Slack**        | "Pick the channels your partners are in"                     | Dropdown of all workspace channels; bot invited on select |
| **Discord**      | "Pick a channel from your connected server"                  | List of text, announcement, voice, stage, forum and media channels |
| **WhatsApp**     | "Add the first group your partners are in"                   | Bot-join deeplink generated for the group admin           |
| **Email**        | "Enter the email address or list you want to send to"        | Type or paste addresses; or import CSV                    |
| **SMS**          | "Enter the first phone number or list"                       | Type or paste numbers; or import CSV                      |
| **Teams**        | "Pick the channel in your connected tenant"                  | List of teams and channels from the Microsoft Graph API   |
| **Google Chat**  | "Enter the Space ID or invite the bot to a Space"            | Bot invite link for the Space admin                       |
| **Line / Viber** | "Send this invite link to the group admin"                   | Same deeplink pattern as Telegram                         |
| **Mattermost**   | "Pick a channel from your connected instance"                | Channel list from Mattermost API                          |

For platforms where the group admin must do something (Telegram, WhatsApp, Line,
Viber), the waiting screen shows a live status:

```
  ⏳ Waiting for the group admin to use the invite link...

  Send them this if they haven't received it:
  [Copy invite link →]   [Send via email →]   [Send via WhatsApp →]

  [I'll add this group later — skip for now →]
```

"Skip for now" unlocks Step 2 with the sandbox channel (§5.0.2) as a fallback,
so the operator is never completely blocked. The sidebar checklist shows Step 1b
as incomplete until a real channel is added.

**Step 2 — Send a test message:**

Unlocks only after at least one real channel exists. Uses the sandbox channel if
the only registered channel is in the `test` environment. The test fires immediately,
the operator sees the result in their group/channel within seconds, and the step
is marked complete.

**Step 3 — Send to real channels:**

Unlocks after a successful test. This is the first production send. The composer
opens pre-populated with a simple template so the operator has somewhere to start.

**The checklist in the sidebar:**

```
Getting started
  ✓  1a  Telegram connected
  ✓  1b  FastCo Partners Group added
  ○   2  Send a test message        [Go →]
  ○   3  Send your first announcement
```

Persists in the sidebar until all four steps complete, then disappears quietly.
No nagging after completion. Each completed step stays ticked for the operator's
confidence — they can see what they've done.

**Platform language matches what the customer's recipients use.**

We don't say "channel" uniformly. We reflect the platform's own vocabulary:

| Platform | We say                 |
| -------- | ---------------------- |
| WhatsApp | group / broadcast list |
| Telegram | group                  |
| Slack    | channel                |
| Teams    | channel                |
| Discord  | server / channel       |
| Line     | group                  |
| Viber    | group                  |
| Email    | list                   |
| SMS      | list                   |

**Scheduled times are always unambiguous.**

```
Send at: Friday 14 Nov 2025, 9:00 AM
         London time (GMT+1) · Stored as 08:00 UTC

[Change timezone]
```

Never "9:00 AM" with no timezone context.

---

### 6.6 Frequency Capping — Don't Let Operators Spam Their Partners

Partners who receive 12 announcements in a week will mute the bot, ask to be
removed, or quietly stop reading. The product must protect the operator's
relationship with their partners, even from the operator themselves.

**Send frequency dashboard (visible per partner):**

```
Partners → TechPartners Ltd → Activity

  Last 7 days:
    4 announcements sent    2 reminders sent    1 endpoint alert

  ⚠ High frequency — TechPartners has received 6 messages this week.
    Industry best practice: no more than 3–4 per week for non-urgent comms.
    [Send anyway]  [Schedule for next week instead →]
```

The warning is advisory by default — operators are not blocked. Admins can
promote it to a hard block in settings.

**Org-level frequency limits (optional, off by default):**

```
Settings → Announcements → Send frequency limits

  Per partner per 7 days:   [Warn at: 5]   [Block at: 10]
  Per partner per 24 hours: [Warn at: 2]   [Block at:  4]

  Exceptions:
  [✓] Announcements marked "Urgent" bypass frequency limits
  [✓] Acknowledgment follow-ups (automated reminders) are not counted

  [Save]
```

**Frequency counts show in the send targeting panel:**

When an operator targets specific partners in the send targeting step, each
partner card shows their receive frequency for the past 7 days:

```
Select targets:

  [✓] TechPartners Ltd        ⚠ 5 this week
  [✓] FastCo                  2 this week
  [✓] GlobalCo                0 this week
  [✓] Acme Corp               1 this week
```

Partners at or near the limit are visually flagged. The operator can deselect
them and schedule for later without losing the rest of the send.

---

## 7. Progressive Onboarding — Value First, Power Later

Two things happen at different timescales and must not be confused:

```
SETUP — happens once (days 1–3):
  ─────────────────────────────────────────────────────────────────
  Connect your platform(s).  Slack: 5 min.  Telegram: 2 min.
  WhatsApp: submit + wait 1–3 days.  SMS US: submit + wait 1–2 days.
  Do this once. You never redo it.

OPERATIONS — happens forever, starting day 1:
  ─────────────────────────────────────────────────────────────────
  New partner onboards → create their group → add channel to ChannelOps (30s)
  New alert need       → create Slack channel → add to ChannelOps (15s)
  Endpoint added       → add monitoring target → pick alert destination (60s)
  This is daily work. [+ Add channel] is always one click away from anywhere.
```

**Progressive feature discovery (separate from channel registration):**

```
Day 1   — Connect one platform → add first partner channel → test → send
Day 2   — "Invite a teammate to help manage channels."
Week 1  — "See what partners are saying — turn on partner replies for your most active channel."
Week 2  — "Route partner messages to Linear / PagerDuty so nothing gets missed."
Week 3  — "Watch a partner API for issues before they report them — set up an API health check."
Month 2 — "Automate acknowledgment follow-up reminders."
Month 3 — "A second team wants to use ChannelOps — create a new Space for them."
Month 4 — "Connect ChannelOps to your AI workflow with the MCP server."
```

All banners: dismissible, 7-day cooldown, one active at a time, never stack.

**Emergency stop — "Pause all sends":**

Available in Settings → Emergency stop (also reachable from the top nav at any time).
When activated:

```
⛔ All outgoing sends are paused.

  This affects:
  • Scheduled announcements queued for the next 24 hours (held, not cancelled)
  • Active reminders (paused, not ended — resume resumes them)
  • Ack follow-ups (paused)

  Already-sent messages cannot be recalled.

  [Resume all sends →]   [Cancel pending scheduled sends →]
```

Use this if a message was sent in error, a campaign target was wrong, or a
system issue is causing unexpected sends. Sends that were in-flight at the moment
of pause are not affected — only sends that had not yet fired.

### 7.0 First Channel Added — Success State (End of Step 1b)

After the first channel is added and confirmed, we celebrate it — don't drop the
operator back on a blank list. This is the moment they go from zero to ready.

```
✓  FastCo Partners Group is ready to receive announcements.

   Platform:  Telegram
   Status:    Active — production

   Your partners will see messages from "Acme Corp Comms" posted by @ChannelOpsBot.
   (You can set a custom display name and avatar in Settings → Branding.)

   ──────────────────────────────────────────────────────
   → [Send a test message →]          ← primary — advances to Step 2
   → [Add another channel →]          ← secondary — returns to Step 1b modal
   → [Add a partner (optional)]       ← tertiary
   → Go to dashboard                  ← plain link
```

A partner is not needed to send. The success screen does not ask for one; it
offers "Add a partner" as an optional action. Partners and Segments appear in
the sidebar only after the first channel is connected, each marked "Optional"
with one line saying what it is: "A partner is a company or person you send to.
You can send to your channels without adding any." and "A segment is a saved group
of partners, for example everyone tagged 'validators'."

**Before the first send:** the compose page checks that the space the person is
writing in has a channel. If it has none, it says so at the top, before the
person writes — "Connect a channel first so there is somewhere to send." — with a
link to Settings → Integrations, and the format button stays off until a channel
exists. The setup checklist ticks "Connect a channel" only when the working space
has a live channel.

Every first channel is a concrete win. The operator can see it, name it, and
immediately test it. The next action is always clear and singular.

**If the operator added more than one channel in Step 1b:**

```
✓  3 channels added:

   FastCo Partners Group       Telegram  · FastCo     · production
   EMEA Partners Group         Telegram  · EMEA Group  · production
   #acme-partners              Slack     · Acme Corp   · production

   → [Send a test message →]
```

All added channels are shown. The test in Step 2 goes to whichever channel
the operator selects — they see the exact result in the real group.

### 7.0.1 "Getting Ready" Widget — Unified Pending States

When multiple items are pending at once (WhatsApp Meta approval, 10DLC, DNS
propagation), a single consolidated widget appears at the top of the dashboard
rather than separate banners on each platform card:

```
Getting ready — 2 items pending
──────────────────────────────────────────────────
  ⏳ WhatsApp: Meta business approval (day 1 of ~2)
     We'll email you when approved.

  ⏳ SMS: US carrier registration (submitted 4 hours ago, ~36h remaining)
     International SMS is available now. US numbers pending.

  ✓ Email domain: DNS verified
──────────────────────────────────────────────────
  While you wait: [Compose your first announcement →]
```

One widget. Clear ETAs. Always a suggested next action. Disappears automatically
when all items resolve. No badge accumulation elsewhere while this is open.

### 7.0.2 First Context — Set During Onboarding (the first Space is created for you)

The operator's first Space is created automatically during signup, and a new company's
first Space is open to join. Setup itself does not ask about Spaces. It asks two plain
questions, the organisation name and the name partners see as the sender:

```
Set up your organisation

  Organisation name:    [ Acme Corp                   ]
  Sender display name:  [ Acme Corp Partner Updates   ]

  [Continue →]
```

Then, once per person, a full-screen "Choose your Space" page appears before the dashboard.
It is shown to everyone on their first sign-in: the company creator, an invited member, an
admin. There is no way to skip it, because everyone must belong to a Space. The page offers:
continue in a Space they already belong to (a Space they were invited to comes first, with
"Invited by <name> · <role>"); join an open Space, as a viewer, said plainly ("You will join as
a viewer: you can look around now, and a Space admin can give you the right to send.");
ask to join a by-invitation Space; and, for people who may create Spaces, create a new Space.
Every Space card has "See who is in it", which lists names and roles, never emails. A request
to join never expires, can be withdrawn, and can be sent again once a day. Space Admins and
Org Owners and Admins are emailed, see a badge on Spaces and a banner on the Spaces page, and
approve (as a viewer, or a role they pick) or decline on the Space settings page; the person is
emailed the answer. The welcome tour runs after the choice. Existing people are not asked again.

Every channel added
is assigned to the space the person is working in, which is the first space until
there is a second one.

Spaces are always visible. The top of the sidebar shows the Space the person is
in, by name, even when there is only one; its menu lists their Spaces and offers
"All Spaces", "Create a Space" and "Leave this Space". A compact scrollable strip
of Spaces, with a dashed "Create a Space" card first, tops the Dashboard and the
Spaces page. Compose and Channels say which Space they act on ("Sending in: Tech
Operations", "Channels in: Tech Operations"). The one-line explanation is: "A Space
keeps one team's channels, messages and members apart from another's." The choice
of Space on the compose page and when adding a channel is still shown only to
people who belong to two or more Spaces, since there is nothing to choose among
one. Anyone who can send (Space Operator and above, Org Admin, Org Owner) can
create a Space and becomes its Space Admin. Nobody can leave their only Space:
"You need to be in at least one Space. Join another first." When a channel cannot
be put in a space automatically (several spaces and no working space), the
Channels page lists it with a control to add it to one.

**When a second team joins (month 3+):**

When a new team member signs up with a different email domain, or an existing
member requests access to a separate operational context, a nudge appears:

```
  Sarah Chen wants to use ChannelOps for "Marketing & Community".
  This looks like a separate team from "Tech Operations".

  Create a new Space for Marketing & Community?  [Yes, create Space →]  [Add to existing Space →]
```

This prevents the common problem of a second team being dumped into the first
team's Space and causing announcement targeting confusion.

### 7.0.3 Invite Teammates — Step 2 of Onboarding

After the first channel connects and the operator sends their first test:

```
Your setup is working. Invite a teammate to help manage channels.

  Email:       [colleague@acmecorp.com    ]
  Space:       [Tech Operations ▾   ]  ← defaults to the current Space; the choice is shown only when there are two or more Spaces
  Space role:  [Space Operator ▾         ]  ← labelled just "Role" when there is one Space

  [Send invite →]

  Or share this link:  channelops.io/invite/org-abc123  [Copy →]

  [Skip for now]
```

The invite includes the Space assignment at the point of invite — the invited user
arrives already scoped to the correct Space and role. With one Space the person
only picks a role, and the invite goes to that Space. The inviting Owner can change
either at any time from Settings → Team.

Space role options in the invite dropdown, with inline descriptions:
- **Space Admin** — full control, approves sends
- **Space Operator** — runs the Space day to day and approves; cannot change settings or remove people
- **Space Drafter** — write drafts only; Admins approve
- **Space Viewer** — read-only access

Why this matters: teams that involve at least 2 people in the first week have
dramatically lower churn. Solo operators have no one to hand off to when they
leave the company — and an orphaned ChannelOps account is a support problem.

### 7.0.4 Welcome Tour

The first time a person signs in to the app (not on the connect-a-platform setup page), a welcome window greets them by
first name with "Write once. Deliver everywhere. Track every response." and offers "Show me around" or "Skip for now".
The tour has up to six steps, each dimming the page and highlighting one real part of the sidebar (Compose, Channels,
Announcements, Conversations, the setup checklist, Help); a step the person's role does not see is dropped. Finishing,
skipping or closing marks it as seen on the person's account (`users.tour_seen_at`; everyone who existed when it shipped is
marked as seen), with a browser mark as a fallback if the call fails. "Help: take the tour" at the bottom of the sidebar
replays it at any time without changing the mark. It is keyboard friendly, opens the sidebar on a phone, and does not
animate when the person prefers reduced motion.

### 7.0.5 Your Own Bot or App

Under Integrations a customer can add a Telegram bot or a Slack app of their own, with its own name and picture, or
ask us to make it. "Want us to make a Telegram bot / Slack app for you?" takes a name (and a username for Telegram) and an
optional note. Several requests can be open at once; one open request per name and platform. Each shows a status (We are on
it, Ready, Not possible) with our note, and an open one can be cancelled.

Making a bot needs a person in Telegram, and a Slack app's picture can only be set in Slack, so this stays a staff task:
the admin app lists requests ("Bot and app requests"), staff make the bot or app, paste the token (Telegram) or the Client ID,
Client Secret and Signing Secret (Slack), and the customer is emailed. A Slack app then waits for the customer to choose
"Install in Slack". Staff can also reject with a reason the customer reads.

### 7.1 Test-First Gate for New Users

```
Ready to send — or check it first?

  [Send a test to yourself →]   [Send to partners]
  ↑ Recommended                  ↑ If you're confident

← "Send a test" is the default (primary button)
```

After test: `[Looks good — send to everyone →]  [Edit message]`

**What "send a test" means — shown on first use only:**

The first time an operator clicks "Send a test to yourself," a one-line
explanation appears inline (not a modal, not a help article):

```
✓ Sending to your test channels — private channels only you can see.
  Nothing goes to your actual partners.
```

This explanation appears once. It does not appear again. The "test vs live"
distinction is explained without the words "environment," "staging," or
"production" — all of which mean nothing to a non-technical user.

**Making a test channel (DEV-162).** A channel is Live unless someone makes it a test channel. On the Channels page,
the Live or Test label of each channel opens a menu: "Make this a test channel" or "Make this a live channel". Under the
page title: "A test channel only receives test sends, so you can check a message before it reaches partners. Live and
test never mix." "What is a test channel?" explains how to make one, that "Send test" in the composer goes only to the
Space's test channels, and that a test channel never receives a real send. With no test channel in the Space, "Send test"
says "Make one of your channels a test channel first." with a link to Channels. The setup checklist step is "Make a test
channel". A test channel shows "No audience" and does not count in an audience's channel numbers; making a live channel a test channel
keeps its audiences, and making a test channel live asks "Pick an audience before making this channel live." Changing a channel's Live or Test setting, or the partner it is linked to, needs permission to operate a Space
the channel is in (Org Owner, Org Admin, Space Admin, Space Operator); others see "You do not have access to change this
channel."

**Post-send ack nudge — closing the feedback loop:**

After every production send where acknowledgment tracking was NOT enabled, the
post-send confirmation screen shows a single persistent nudge:

```
✓ Sent to 23 channels.

  You won't know if partners acted on this without acknowledgment tracking.
  [Enable ack on your next announcement →]

  ← Shown for every non-ack send, for the first 5 sends.
     After 5 sends it becomes a smaller card in the sidebar.
```

This nudge is the primary mechanism for getting operators onto ack tracking —
the most powerful retention feature in the product — without requiring a separate
discovery journey.

### 7.2 Announcement Approval Workflow

Many teams — especially in fintech, healthcare, and large enterprises — need a
senior person to approve a message before it goes out. A poorly worded partner
announcement is expensive to walk back.

**Approval mode** is a single toggle in Settings. Advanced settings (who can
approve, escalation, multi-approver) are collapsed by default and revealed only
on demand — so a non-technical admin can turn on approvals in one click:

```
Settings → Announcements

  ○ Anyone can send immediately
  ● Announcements need approval before sending

  [Advanced options ▾]  ← hidden by default; click to expand quorum,
                           multi-approver rules, and escalation timeouts
```

When enabled, the send flow changes:

```
Operator composes → clicks "Submit for approval"
         │
         ▼
Admin receives notification:
  Subject: "Approval needed: Action Required — v3.2 Upgrade"

  [Preview in full →]  [Approve and send →]  [Edit →]  [Reject]

  Scheduled for: Friday 14 Nov at 9am London time
         │
         ▼
Admin approves → message queued / sent as planned
         │
         ▼
Operator notified: "✓ Your announcement was approved and sent."
```

If an approval is rejected:
- Operator is notified with the admin's rejection note
- Announcement returns to `draft` status
- Operator can edit and resubmit

Approvals are recorded in the audit log: who submitted, who approved/rejected, when.

**Approval for scheduled announcements:**
If the admin approves a scheduled announcement, it is queued for the scheduled time.
If the scheduled time passes without approval, it expires — **not silently deleted**.
The operator receives:

```
⚠ "v3.2 Upgrade" missed its scheduled send time (9am Fri 14 Nov).
  The announcement is in draft. You can reschedule and resubmit for approval.

  [Edit and reschedule →]   [Delete]
```

The announcement is preserved in draft state. The operator can reschedule and resubmit
without rewriting from scratch.

**Admin edits during approval — policy:**

The approval email includes an "Edit →" button so the Admin can fix minor issues
(typo, wrong date) without routing back through the Operator. However, if an Admin
edits the announcement content (not just metadata like send time), the Operator
receives a notification:

```
ℹ Sarah (Admin) made changes to "v3.2 Upgrade" before approving.

  [View what changed →]   ← diff view of the Admin's edit vs your original
```

The change is recorded in the audit log. The Operator cannot block the approval
but is always informed of content edits before the message goes out. Admins who
only change the send time (not the message body) do not trigger a notification.

**Approval escalation — preventing urgent announcements from getting stuck:**

If an admin is unavailable and an announcement is urgent, a stuck approval can
cause real damage. The escalation settings prevent this:

```
Settings → Announcements → Approval escalation

After  [24 hours ▾]  without a response:
  ○ Expire the announcement and notify the operator
  ○ Escalate to backup approver: [select teammate ▾]
  ○ Auto-approve and send (use only for time-sensitive announcements)

For announcements marked "Urgent" (operator flag):
  Skip escalation timer — notify all Admins immediately
```

Operators can flag an announcement as Urgent when submitting:
```
[Submit for urgent approval →]  — notifies all Admins simultaneously
                                   with "URGENT" in the subject line
```

This prevents one unavailable admin from blocking a network-wide incident notice.

**Approver "out of office" — preventing stuck queues:**

Any Admin can mark themselves as temporarily unavailable. This auto-routes their
pending approval queue to a designated backup:

```
Settings → My account → Approval availability

  ● Available
  ○ Unavailable until: [14 Nov 2025]
    Auto-route my pending approvals to: [Sarah Chen ▾]

  [Save →]
```

When an unavailable approver is the only approver for a pending announcement,
the operator is notified proactively — before the timeout fires:

```
ℹ James Park (your approver) is marked as unavailable until 14 Nov.
  "SDK v4 Upgrade" is queued for approval.

  [Reassign to Sarah Chen →]   [Notify James anyway →]   [Submit as Urgent →]
```

**Stuck approval escalation email:**

If an announcement has been pending for longer than the configured window, the
Owner receives an escalation email regardless of other settings:

```
Subject: ⚠ Approval stuck — "SDK v4 Upgrade" waiting 4 hours

  Submitted by: James (Operator)
  Pending since: 12 Nov 14:00
  Scheduled send: Today at 5pm (2h from now)
  Primary approver: Sarah Chen — no response

  [Approve now →]   [Reassign →]   [View announcement →]
```

### 7.3 Approval Workflow — Multi-Approver, Quorum, and Rejection

**Multiple required approvers:**

Some teams need two or more people to sign off before a message goes out —
legal and comms, or two senior engineers for a network-wide alert.

```
Settings → Announcements → Required approvers

  Approval mode:
  ○ Any one admin can approve
  ● Quorum: [2 ▾] of [3 ▾] designated approvers must approve

  Designated approvers:
  [✓] Sarah Chen (VP Comms)
  [✓] James Park (Legal)
  [✓] Priya Nair (Head of Partnerships)

  [Save]
```

The announcement enters a pending state showing each approver's status:

```
"SDK v4 Upgrade" — Pending approval (1 of 2 required)

  Sarah Chen      ✓ Approved  ·  12 Nov 14:05
  James Park      ⏳ Pending  ·  notified 12 Nov 14:00
  Priya Nair      —  Not required this round (quorum met with 2 of 3)

  Waiting for: James Park
  [Send reminder to James →]
```

Once quorum is reached, the announcement is automatically approved and queued.

**Rejection with comments:**

When an approver rejects, they must provide a reason. The operator sees the
rejection note and can address it before resubmitting:

```
❌ "SDK v4 Upgrade" was rejected by James Park

  Rejection note:
  "The legal disclaimer in paragraph 2 needs updating — use the Q4 wording.
   Also the deadline date is wrong (should be 21 Nov not 14 Nov)."

  [View full announcement →]   [Edit and resubmit →]   [Delete]
```

The announcement returns to draft. The rejection reason is preserved as a
thread on the announcement for context when resubmitting.

**Partial approvals — what happens if one approver approves and another rejects:**

```
  Sarah Chen      ✓ Approved  ·  12 Nov 14:05
  James Park      ❌ Rejected  ·  12 Nov 15:20
                  "Update the legal disclaimer"

  Status: REJECTED — approval voided by rejection.
  Sarah's approval is cleared. Operator must edit and resubmit to all approvers.
```

A single rejection voids the round — the operator cannot selectively re-route
to only the rejecting approver. This prevents approval being gamed by resubmitting
after a friendly approver has already approved.

**Per-announcement approval bypass (for genuinely urgent situations):**

An Owner (not Admin) can bypass the approval workflow for a specific announcement:

```
⚡ Override approval — Owner only

  Reason (required):
  [Service outage — partners need this immediately, no time for approval cycle]

  This override is logged and all Admins are notified.

  [Override and send →]
```

Override is a permanent audit record, visible to all admins. It cannot be hidden
or deleted. The deliberate friction (reason required, all admins notified) ensures
it is used sparingly.

---

## 8. The Composer — WYSIWYG Editor with Live Platform Previews

### 8.1 Rich Text Editor

**Default state — as simple as an email:**

When the composer opens, only the essential elements are visible. Everything
else is collapsed. A non-technical user sees a blank writing area and a send
button — nothing more:

```
┌─ New announcement ──────────────────────────────────────────────────────────┐
│                                                                             │
│  Write your announcement here...                                            │
│                                                                             │
│                                                                             │
│                                                                             │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘

  [+ Formatting]   [+ Options]                              [Send →]
```

Clicking **[+ Formatting]** expands the toolbar:

```
┌─ New announcement ──────────────────────────────────────────────────────────┐
│  Bold  Italic  Underline  Strike  |  Code  |  Bullets  Link  |  Improve ✦  │
│ ─────────────────────────────────────────────────────────────────────────── │
│  Action Required — Platform v3.2 Upgrade                                   │
│                                                                             │
│  Please upgrade your integration to Platform v3.2 before Friday 14 Nov.   │
│  See the full migration guide here:                                         │
│  https://docs.example.com/integrations/migration/v3-upgrade                │
│                                                                             │
│  Steps required:                                                            │
│  • Pull the latest SDK release                                              │
│  • Update your configuration file                                           │
│  • Restart the service                                                      │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘

  [− Formatting]   [+ Options]                              [Send →]
```

Clicking **[+ Options]** expands: scheduling, confirmation tracking,
attachments, and channel targeting overrides (see §8.3, §8.6, §8.7).

The toolbar state (expanded/collapsed) is remembered per user.

**Toolbar buttons are always labelled — no icon-only ambiguity.**
Every button has a visible text label or, for icon-only variants, a tooltip
on hover. No customer should have to guess what a button does.

**"Improve ✦" — AI formatting assist:**

The "Improve ✦" button is not a magic rewrite button. It does two specific things
the operator can preview before accepting:

1. **Format for each platform** — this is not AI. The raw Markdown text is rendered for every
   connected platform by fixed rules, so it is free, always the same, and works with no AI key or
   credits. "Improve ✦" is an optional extra on top of it.
2. **Improve clarity** — if the message has grammatical issues, unclear structure,
   or excessive jargon, it suggests a cleaner version. The operator sees both the
   original and the suggestion side by side and chooses.

```
Improve ✦ →

  [Keep original]   [Use improved version]

  Original:   Please ~~do~~ the v3.2 upgrade ~~asap before we break~~
  Suggested:  Please **complete** the v3.2 upgrade **before Friday 14 Nov**
              **to ensure continued service.** [Full guide →]
```

The diff view highlights **additions in green** and ~~deletions in strikethrough~~
inline, so the operator sees exactly what changed at a glance without having to
read both paragraphs to spot the difference.

The operator is always in control. AI suggests — operator decides. Nothing is rewritten by AI
unless "Improve ✦" is pressed, and the operator's own text is never overwritten: the improved
version is shown beside it per platform with "Use my version" and "Use the improved version".
Going back to Compose rebuilds every Preview from the operator's text. The AI review and the
send-time suggestion run only when "Check my message" is pressed.
The button is labelled "Improve ✦" not "AI" — most non-technical users understand
"improve" better than "AI."

**"Improve ✦" failure state:**

If the AI call fails (API unavailable, quota exceeded, network error):

```
⚠ Couldn't improve right now — try again in a moment.
  [Retry →]   [Send as-is]
```

The message is never lost. "Send as-is" is always available. The operator can
compose, format, and send without AI — the AI is an enhancement, never a blocker.

If the failure is due to plan quota exhaustion, the error is specific:
```
⚠ AI quota reached for this month (30,000 / 30,000 used).
  Your message is ready to send as-is, or buy more AI credits.
  [Buy credits →]   [Send as-is]
```

**"Paste and clean" — the most common non-tech workflow:**

Many operators paste content from Google Docs, emails, or Word files. Pasted content
often includes extra formatting, line breaks, or platform-specific characters.

On paste of 100+ characters, a prompt appears:
```
Pasted text detected.

[Keep formatting as-is]   [Clean up formatting ✦]

← "Clean up" removes extra spaces, fixes lists, and prepares it for platform sending.
```

**Duplicate-send guard:**

If the operator tries to send an announcement that was already sent to the same
channels within the last 2 hours, a warning appears before the send completes:

```
⚠ This announcement was already sent to these 14 channels 23 minutes ago.

  Send again?  This will post a second copy to all matching channels.

  [Cancel]   [Yes, send again →]
```

Cancel is the primary action. This prevents accidental double-posts.

**Platform limitation warnings — shown inline as you type:**

```
⚠ Underline not supported in Slack or WhatsApp — renders as bold.
⚠ Bullet lists render as plain dashes in Telegram and WhatsApp.
⚠ Hyperlink labels not supported in WhatsApp — URL will appear as plain text.
⚠ Message exceeds SMS limit (160 chars). A short-form SMS variant will be auto-generated.
⚠ 6 WhatsApp recipients have no active session — a pre-approved template will be used
  for their first message. [Preview template →]
```

### 8.2 Live Platform Previews

The preview strip shows panels for all connected platform families. Added automatically
as the customer connects new platforms.

```
Previews: [Slack] [Teams] [WhatsApp] [Telegram] [Email] [SMS]
```

**Formatting support by platform:**

| Format          | Slack  | Teams | G.Chat | Telegram | WhatsApp  | Line | Viber | Discord | Email | SMS       |
| --------------- | ------ | ----- | ------ | -------- | --------- | ---- | ----- | ------- | ----- | --------- |
| Bold            | ✓      | ✓     | ✓      | ✓        | ✓         | ✓    | ✓     | ✓       | ✓     | —         |
| Italic          | ✓      | ✓     | ✓      | ✓        | ✓         | ✓    | ✓     | ✓       | ✓     | —         |
| Underline       | → bold | ✓     | ✓      | ✓        | → bold    | —    | —     | —       | ✓     | —         |
| Strikethrough   | ✓      | ✓     | ✓      | ✓        | ✓         | —    | —     | ✓       | ✓     | —         |
| Hyperlink label | ✓      | ✓     | ✓      | ✓        | plain URL | ✓    | ✓     | ✓       | ✓     | shortened |
| Bullet list     | ✓      | ✓     | ✓      | dashes   | dashes    | ✓    | ✓     | ✓       | ✓     | —         |
| Code block      | ✓      | ✓     | ✓      | ✓        | monospace | —    | —     | ✓       | ✓     | —         |
| Link unfurl     | ✓      | ✓     | ✓      | ✓        | ✓         | ✓    | —     | ✓       | ✓     | —         |

**Character count and truncation warnings:**

Platform character limits are enforced in the preview strip, not as a hard editor
block. The operator writes freely in the source editor; the preview panels show
what will actually be sent, including truncation if a limit is exceeded.

| Platform                   | Limit                 | Warning threshold         |
| -------------------------- | --------------------- | ------------------------- |
| Telegram                   | 4,096 chars           | 80% (3,277 chars)         |
| Slack Block Kit text block | 3,000 chars           | 80% (2,400 chars)         |
| Discord message            | 2,000 chars           | 80% (1,600 chars)         |
| WhatsApp                   | 1,024 chars           | 80% (819 chars)           |
| SMS                        | 160 chars (1 segment) | at 161 (segment boundary) |
| Email                      | no enforced limit     | —                         |

Each preview panel shows a compact indicator at its bottom-right corner:

```
[Telegram preview]                              1,843 / 4,096  ✓
[Slack preview]                                 2,611 / 3,000  ⚠ 87%
[SMS preview]                                     163 / 160    ✗ 2 segments
```

At 80% the indicator turns amber. At 100%+ it turns red and the preview panel
shows the truncation point with a dashed line and a label:

```
┌─ Telegram ─────────────────────────────────────────────┐
│  ...see the full migration guide here:                  │
│  docs.example.com/v3-upgrade                           │
╌╌╌╌ Message truncated at 4,096 chars ╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌
│  (The next paragraph will not be sent)                 │
└────────────────────────────────────────────────────────┘
⚠ Message exceeds Telegram limit. [Split into two messages →] [Shorten content →]
```

"Split into two messages" is available for Telegram and Slack — ChannelOps sends
multiple sequential messages for the same announcement. The split point is
suggested at the last natural paragraph break before the limit. The operator
can drag the split point to any paragraph boundary.

For SMS, exceeding 160 characters causes the message to split into concatenated
segments. The preview shows the segment count and the per-segment cost implication:

```
[SMS preview]  Segment 1 of 2  (billing: 2 SMS credits per recipient)
```

### 8.3 Cross-Platform Send Targeting

**The default is always the right thing.** For most sends, the operator wants
to reach every channel in their current context. The default is pre-selected
and ready — no interaction required before hitting Send.

```
Send to:   ● All channels (18)   ○ Filter by tag or partner

  ✓ 18 channels — ready to send

  [Send test first →]   [Submit for approval →]   [Send now →]
```

That is all a non-technical user sees. One click to send.

**When filtering is needed** (e.g. only send to a subset of partners, not all):
the "Filter by tag or partner" radio reveals filter controls. Tags and partner
selectors are greyed out with a "No tags yet" / "No partners yet" placeholder
if the org has not set them up — removing the confusion of an empty dropdown:

```
Send to:   ○ All channels (18)   ● Filter by tag or partner

  By tag:     [partners ×]  [+ add tag]
              ─ or ─
  By partner: [Acme Corp ×]   [+ add partner]

  Exclude:    [+ exclude a specific channel]

  Matching channels (7):
  ✓ Operations Telegram Group      ✓ #ops-alerts Slack
  ✓ Acme Corp Telegram             ✓ Acme Corp Slack
  ... 3 more  [Show all →]

  Skipped:
  ✗ #updates (Teams)   — connection expired  [Reconnect →]

  Send at:    ○ Now   ○ Schedule: [Fri 14 Nov 2025 9:00am] (GMT+1 London ▾)

  [Send test first →]   [Submit for approval →]   [Send now →]
```

The "Exclude" option applies after all inclusion rules. Common use case: "send to
all [partners] except PartnerX who we've already contacted directly."
Exclusions are stored on the send event (not permanently on the partner).

**First-time user with one channel:** the targeting step is hidden entirely.
When an org has only one channel, "Send to: All channels (1)" is shown as
static text — no UI needed. The targeting controls appear once a second
channel is added.

**Pending and disconnected channels in the send preview:**

The send preview always shows the full status of every channel matched by the
targeting rules — including channels that are pending (platform connection not yet
approved) or currently disconnected. The operator knows exactly what will and will
not be sent before confirming:

```
Send to: All partners (25 channels matched)

  ✓ 22 channels — ready to send
  ⏳  1 channel  — pending
                   Teams: FastCo workspace (admin approval in progress)
                   → Will send automatically when approved. You'll be notified.
  ✗  2 channels  — disconnected
                   FastCo Slack — token expired      [Reconnect →]
                   EMEA Teams   — token expired      [Reconnect →]

  [Send to 22 ready channels →]   [Wait for all 25 →]   [Cancel]
```

"Send to 22 ready channels" dispatches immediately to the 22 healthy channels and
marks the 2 disconnected as failed (retriable). "Wait for all 25" holds the send
in `queued` state until the pending channel resolves or the disconnected ones are
reconnected; the operator is emailed when the send eventually fires (or if it
cannot fire within 48 hours).

Disconnected channels always show [Reconnect →] inline — the operator can resolve
without leaving the send confirmation screen.

**Timezone display:**
Scheduled times always display in the customer's local timezone with the timezone
name shown explicitly. Stored in UTC internally. The UI converts both ways
transparently. There is no confusion about "9am where?"

**Date and time picker (built):** wherever a person sets a date and time (the send time, a
confirmation deadline, a reminder deadline, approval availability, a legal hold) one picker is
used: a calendar, a time field and a time zone. The zone starts on the browser's zone, a choice is
remembered in the browser, and the picker says the zone in words and shows the same moment in UTC.
The value it hands over is always a UTC time. An hour the clocks skip (spring) moves forward and the
picker says so; an hour that happens twice (autumn) uses the first. Changing the zone of a time
that is already set only changes how it is shown; the moment stays the same. A time that has
passed is refused with a plain message. A schedule or deadline shown on a page carries its zone name, in
the viewer's own zone.

**Stopping or editing a scheduled send (built):** a scheduled message shows Stop sending and Edit.
Stop sending cancels it, releases its credits and removes its queued send. Edit takes it back to a
draft (send time kept, approvals and prepared recipients cleared) and opens the composer; it goes
through approval and credit checks again when sent. Neither works once a send has started. The
worker refuses to send a draft, cancelled or pending-approval message, or a scheduled one more than
a minute early, so a queued send that could not be removed still does not go out.

**Who gets this (built; DEV-168):** on the page for writing an announcement, who gets the message is one card titled
"Who gets this". A segmented control chooses Everyone, Audiences or Specific channels. Audiences are selectable rows with
their channel counts. Channels are listed under a search box with a platform dot and audience tags, and a footer shows how
many are picked with "Clear all" and "One from each audience". When there is a choice of Slack app or Telegram bot, a short
"Send ... messages through" row sits in the card. Beside the main button a line says who gets it ("Sending to 3 channels"),
and says why the button is off. The Space is shown once. The reminder form uses the same picker.

### 8.4 Link Unfurl Preview

URL pasted → server fetches Open Graph metadata → platform-specific link cards shown
in preview panels immediately (~200ms).

Server-side fetch avoids CORS and allows caching. Results cached 1 hour per URL.

If no Open Graph tags: "No preview available — will appear as a plain link."

### 8.5 Demo Mode

Full composer + live previews + link unfurl on marketing site. No account required.
Draft preserved on signup. `localStorage` saves the draft if the tab is closed —
restored automatically on return with "Welcome back" prompt.

### 8.6 Confirmation Tracking — Know Who Has Acted

When an operator needs to know which partners have actually acted on an announcement
(not just received it), they turn on confirmation tracking. This surfaces as a
single yes/no question in the [+ Options] panel — not a separate workflow:

```
┌─ Options ───────────────────────────────────────────────────────────────────┐
│                                                                             │
│  Track who confirms?                                                        │
│  Partners get a button to tap (or a reaction to leave) when they're done.  │
│  You'll see a live list of who has and hasn't responded.                    │
│                                                                             │
│  [✓] Yes — track confirmations                                              │
│                                                                             │
│      Remind anyone who hasn't confirmed every  [24 hours ▾]                │
│      Stop reminding after                      [Fri 14 Nov 5pm ▾]          │
│                                                                             │
│      [See what the confirmation button looks like →]                       │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

The label is "Track who confirms?" — not "Request acknowledgment." Plain English
the user understands without explanation.

**Cost transparency (shown before first confirmation-tracked send):**

The first time an operator enables confirmation tracking, a one-time explanation
appears — particularly important for WhatsApp and SMS where every follow-up
is a chargeable message:

```
  Quick note before you send:

  Confirmation tracking will send a follow-up to anyone who doesn't respond.
  Based on your current channel count (22 channels), this could send:

    1 initial message  +  up to 3 reminders per non-responder
    = up to 88 messages total if no one responds

  WhatsApp estimated cost: $4.40–$17.60  (22–88 messages × $0.20)
  Remaining this month: 410 of 500 WhatsApp messages  [View plan →]

  [Got it — continue]   [Turn off confirmation tracking]
```

This appears once. Subsequent sends with confirmation tracking skip this screen
unless the WhatsApp/SMS channel count increases by more than 20%.

The cost estimate uses the current matched channel count. It recalculates live as
targeting rules change.

When enabled:
- The announcement goes out with the confirmation mechanism added per platform
  (tap button, reaction, card button, email link, or SMS keyword — see §19)
- ChannelOps tracks who has confirmed, per partner
- Follow-up reminders fire automatically to unconfirmed partners on the set interval
- Operator sees the live progress view on the announcement detail page (§19.4)

This is a single operation. The operator does not need to create a separate reminder.

**How each platform confirms (as built):**

| Platform | Control | Where the tap or click lands |
|---|---|---|
| Slack | A "Confirm" button under the message. Clicking it replaces the button with "Confirmed". | `POST /api/connectors/slack/interactions`, signed with `SLACK_SIGNING_SECRET`. The Slack app's Interactivity Request URL must point at it. A click counts only from a channel that belongs to that confirmation. The emoji poll still counts reactions. |
| Telegram | A "Confirm" button | Telegram callback, same channel check |
| Email | A confirm link and a "need more time" link in the email | `GET /ack/<token>`, `GET /ack/extend?token=` on the API |
| Every other platform | One plain line, `Confirm: <API address>/ack/<token>` | `GET /ack/<token>` |

A channel that has no partner confirms for itself: its confirmation is its own row (`announcement_acks.partner_id` is empty,
`channel_label` keeps the channel's name) and operators see the channel name where a partner name would be. Confirmation
analytics by partner count partner confirmations only.

---

### 8.7 Attachments and Media

Operators frequently need to include supporting files with announcements:
architecture diagrams, release notes PDFs, screenshots showing an error state,
or upgrade instruction documents. The composer supports file attachments, and
each attachment is handled appropriately per platform.

**Adding an attachment:**

```
Composer toolbar:  [B]  [I]  [Link]  [📎 Attach]  [Improve ✦]  [Preview]

[📎 Attach] opens:

  Drag and drop a file, or [Browse →]
  Supported: photos (JPG, PNG, WebP), video (MP4), audio (MP3, OGG), PDF, Word, Excel and calendar (ICS) files,
             and GIF or TXT for the platforms that take them  ·  Max 5 files
  Size limits are set by staff for each kind: photo 16 MB, video 64, audio 16, document 100 by default

  ┌── Attached files ──────────────────────────────────────────────────┐
  │  Document  upgrade-guide-v4.pdf          2.3 MB    [Remove]       │
  │  Photo     architecture-diagram.png      480 KB    [Remove]       │
  │  Audio     welcome.ogg                   90 KB     [ ] Send as a voice note │
  └────────────────────────────────────────────────────────────────────┘
```

**How attachments are handled per platform:**

| Platform                 | What happens                                                 |
| ------------------------ | ------------------------------------------------------------ |
| Slack                    | File uploaded via Slack API; appears inline as a preview card |
| Teams                    | File uploaded as a SharePoint attachment in the message      |
| Telegram                 | File sent as a document or photo (by type); inline in chat   |
| WhatsApp                 | Image as an image message; PDF as a document message; separate from text |
| Discord                  | File attached to the embed message                           |
| Email                    | Standard email attachment; also linked in the message body   |
| SMS                      | PDF/image stored on ChannelOps CDN; short link included in message body |
| Line / Viber             | Image as image message; other files as file message          |
| Mattermost / Rocket.Chat | Uploaded via API; inline preview                             |
| Google Chat              | Uploaded as a Drive file or inline image                     |

**WhatsApp attachment limitation:**
WhatsApp allows one media item per message (image OR document). If an announcement
has multiple attachments, the first is sent as the media item and the rest are
sent as a follow-up document messages immediately after. The operator sees this
previewed in the WhatsApp variant pane before sending.

**Files and link cards from a linked WhatsApp number (ADR 0044):**
The unofficial linked-phone method (§8.6, ADR 0043) sends files and link cards to groups and channels.

- A group or community announcement group takes photos, video, audio, voice notes and documents. A channel takes
  photos and video only. A file a linked number cannot send (GIF, TXT) and a file a chosen channel cannot take are
  refused, with a plain reason naming the file and the channel, when the message is submitted or approved. The composer
  shows the same note at the preview step. The worker repeats the check.
- The message text is the caption of the first photo, video or document (up to 1024 characters; a longer text goes first
  as its own message). When the first file is audio or a voice note the text goes first as its own message. Each further
  file is its own message. Every message is paced and counted against the burst window and the daily cap, and a message
  is `sent` only when every part went out. A retry carries on at the part that failed and never sends a part twice.
- A voice note is an OGG file the person chooses to send as a voice note.
- A file is uploaded to WhatsApp once per linked number and kind of target (groups and channels take it differently) and
  reused for every target of that kind for a day, so eight groups cost one upload.
- A text with no file and an `https://` address gets a card (title, description and a small picture) from the page's
  Open Graph tags. The page is fetched by the worker through its guarded fetch, which refuses private and internal addresses, within
  3 seconds, and the card is cached for 6 hours. No card never stops a message.
- A shortened link (bit.ly, tinyurl.com, t.co, is.gd) shows a warning under the message. It does not block sending.
- The risk notice says files and links come from the same number and that many files raise the risk.

**Platform preview with attachments:**

The live preview panel (§8.2) shows how the attachment will appear on each
platform — inline image, file card, or link — before sending.

**Attachments and ack tracking:**

When acknowledgment is enabled, the attachment is sent as part of the same
message. On platforms where ack is a button tap (Telegram, WhatsApp), the
button appears below the attachment. On Slack, the ✅ reaction instruction
is in the message caption.

---

### 8.8 Link Tracking

Announcements frequently include links to documentation, upgrade guides,
status pages, or forms. Knowing whether recipients clicked provides the operator
with a meaningful signal — a partner who received and clicked is more engaged than
one who received but ignored.

**Enabling link tracking:**

Link tracking is opt-in per announcement (not per link). When enabled, every
URL in the announcement is automatically wrapped in a tracked short link hosted
on ChannelOps:

```
Composer → Send options

  [✓] Track link clicks
       Links will be wrapped as <API address>/c/xxxxx
       Recipients who click any link in this announcement are recorded.
       (Email: standard pixel + link tracking  ·  SMS: short link only)
```

**What tracking captures:**

| Signal              | Captured                                                     |
| ------------------- | ------------------------------------------------------------ |
| Link clicked        | Yes — timestamp, partner, platform                           |
| Which link          | Yes — if multiple links, each tracked separately             |
| Who clicked         | Partner-level only (not individual user identity within a group channel) |
| Opened (email only) | Yes — 1×1 pixel tracking standard                            |
| Read (non-email)    | No — platforms do not expose read receipts to bots           |

**Delivery detail view with link data:**

```
Announcement: "SDK v4 Upgrade Guide"
────────────────────────────────────────────────────────
Sent to: 24 partners  ·  Delivered: 23  ·  Failed: 1

Link clicks:
  docs.acmecorp.com/sdk-v4     14 of 23 partners clicked  (61%)
  status.acmecorp.com          7 of 23 partners clicked   (30%)

Clicked:  TechPartners ✓  FastCo ✓  GlobalCo ✓  Acme Corp ✓ ...
Not yet:  PartnerX  ·  PartnerY  ·  PartnerZ  [Send follow-up to these →]
────────────────────────────────────────────────────────
```

Partners who clicked without acknowledging can be followed up with a targeted
reminder — "you've read it, please confirm you've completed it."

**Privacy note shown at link tracking opt-in:**

```
ℹ Link clicks are tracked at the partner organisation level.
  Individual user identity is not captured or stored.
  Recipients can disable tracking by modifying the URL
  (removing the tracking prefix).
```

---

### 8.9 Message Correction After Send

Once an announcement has been sent to partner channels, a factual error in
the content is a serious problem. The product provides a structured correction
flow that handles the reality of each platform.

**Initiating a correction:**

Announcements → "SDK v4 Upgrade" → [Send correction]. The dialog opens with the same editor as a new announcement
(toolbar, links, character counts), filled with the text that was sent. Below it the operator chooses how to send:

- Edit the message, or send a new one where it cannot be edited (default)
- Only edit the message (platforms that cannot be edited are left out)
- Only send a new message

A list then shows, per platform the announcement reached, what will happen: "Edited in place", "New message" or "Not sent".
Send is disabled until the text changes, and when the text is over a platform's limit.

**Title:** the dialog has a Title field above the message, filled with the current title. Changing it is optional, and a
correction can change only the title. A title with per-partner variables (`{{name}}`) cannot be changed, so the field is not
shown for it. The list names the new title per platform ("Edited in place, new title", "New message, with the new title").
A message edited in place always keeps its title (the corrected one when it changed): a title line on Slack, Mattermost,
Rocket.Chat, Teams and Google Chat, the embed title on Discord, the heading on Telegram. A correction sent as a new message
is headed "Correction: <title>". The announcement's saved title is updated once a channel has taken the correction.

**Formatting:** the correction is converted to each platform's own format by fixed rules (Slack, Telegram, Discord), with no
AI call, so it costs no credits and is never blocked by a balance. Other platforms receive the text as typed. A Discord
edit replaces the text inside the embed the announcement went out in and leaves its Confirm button. No "Corrected" note is
added; the operator can write one in the text.

**Per-platform correction behaviour:**

| Platform                 | Correction method                           | Recipient sees                       |
| ------------------------ | ------------------------------------------- | ------------------------------------ |
| Slack                    | Message edited in-place via API             | `(edited)` tag appears under message |
| Telegram                 | Message edited in-place                     | Pencil icon on message               |
| Discord                  | Message edited in-place                     | `(edited)` label                     |
| Teams                    | Message edited in-place                     | "Edited" label                       |
| Google Chat              | Message edited in-place                     | "Edited" label                       |
| WhatsApp                 | New message in thread: "CORRECTION: ..."    | Follow-up message                    |
| Email                    | New email with `CORRECTION:` subject prefix | Separate email                       |
| SMS                      | New message: "CORRECTION: ..."              | Separate SMS                         |
| Line / Viber             | New message                                 | Follow-up message                    |
| Mattermost / Rocket.Chat | Message edited in-place                     | Edit history visible                 |

**Delivery log:**

The correction appears as a separate entry in the delivery log with type
`correction`, linked to the original announcement. If any platform fails to
receive the correction, it appears in the same retry flow as a regular failed send.

---

### 8.10 Scheduled Send in Recipient's Local Timezone

International operators with partners across multiple timezones face a specific
problem: "9am" for an announcement is 9am somewhere — but which timezone should
that be, and does it work for all recipients?

**Option A — Single timezone (existing):**
Send at a specific UTC moment. All partners receive at the same absolute time.
Good for urgent/incident announcements where simultaneity matters.

**Option B — Recipient local time (new):**
Send at a specific local time *in the recipient's timezone*. Partners in Tokyo
receive at 9am JST; partners in London receive at 9am GMT. The actual UTC send
time differs per partner group.

```
Composer → Send options

  Send at:
  ○ Specific time   [Fri 21 Nov · 09:00]  [GMT+0 London ▾]
                    All partners receive at the same moment: 09:00 UTC

  ● Recipients' local time   [09:00 ▾]
    Each partner receives at 09:00 in their timezone.

    Preview — estimated delivery times:
      FastCo (Tokyo, JST +9)        →  Fri 21 Nov 09:00 JST  =  00:00 UTC
      TechPartners (London, GMT)    →  Fri 21 Nov 09:00 GMT  =  09:00 UTC
      GlobalCo (New York, EST -5)   →  Fri 21 Nov 09:00 EST  =  14:00 UTC

    Spread: messages will be sent over a 14-hour window.

    ⚠ Not suitable for time-sensitive announcements where all partners
      must receive simultaneously.
```

**Setting a partner's timezone:**

Partner timezone is set on the partner entity page and defaults to the org's
primary timezone. It is set once and reused for all subsequent local-time sends.

```
Partners → TechPartners Ltd → Settings

  Timezone:  [GMT+0 London ▾]
```

**Recipient local time in the delivery log:**

```
Delivery log — "SDK v4 Upgrade"  (local time send)

  FastCo            Delivered Fri 21 Nov 09:00 JST  ✓
  TechPartners      Delivered Fri 21 Nov 09:00 GMT  ✓
  GlobalCo          Delivering at 14:00 UTC (09:00 EST) — in 2h 14m
```

The delivery log shows both the local delivery time and the UTC equivalent,
so the operator understands exactly when each partner will receive.

**Warning: partner with no timezone set:**

If "Recipients' local time" mode is selected and one or more partners in the
target list have no timezone configured, the send UI shows a warning before
submission:

```
⚠ 2 partners have no timezone set — they will receive at the org default timezone
  instead of their own local time.

  FastCo         — no timezone set  [Set now →]
  TechBuilders   — no timezone set  [Set now →]

  [Set timezones and continue →]   [Continue with org default (GMT+0) →]
```

The operator can set the missing timezones inline (opens a quick-edit popover
for each partner) or proceed with the org default. Either choice is recorded in
the delivery log alongside the actual UTC send time for each partner.

---

### 8.11 Draft History and Version Control

**Continuing a draft.** A draft's page has a "Continue" button. It reopens the compose page with the draft's title, message, Space,
email details, attachments and recipients filled in, and the person formats, reviews and sends (or submits for approval) as for a new
announcement. Compose updates that same draft instead of creating another, so going back from Preview and formatting again leaves no
copy. The Space cannot be changed once a draft exists. A Space Drafter ends at "Submit for approval" in a Space that needs approval,
and sees that an operator has to send it in a Space that does not.

Every save of a draft announcement creates a versioned snapshot. This covers the
full pre-send editing lifecycle — compose, improve with AI, edit, re-improve, edit
again. Operators can always recover an earlier version if they overwrite something
useful.

**How versions work:**

```
Announcements → "SDK v4 Upgrade" → [⋯ More] → [Version history]

  v5  Saved by Sarah  Today 14:52  [current]
  v4  Saved by Sarah  Today 14:41
  v3  Saved by Sarah  Today 14:09   ← "Improved ✦" applied
  v2  Saved by James  Today 11:38
  v1  Created by Sarah  Today 09:15  (initial draft)

  [Preview v4]   [Restore v4 as current]
```

Clicking "Preview" opens a read-only diff against the current version:

```
  v4 → v5 changes:

  - Please complete the v3.2 upgrade before Friday 14 Nov.
  + Please complete the v3.2 upgrade before **Monday 18 Nov**.
    The deadline has been extended.
```

"Restore" creates a new version (`v6`) with the content of the selected version
— it does not overwrite existing history. Version numbers always increase; no
destructive rewrite of history.

**Retention:**

| Status         | Draft version retention                             |
| -------------- | --------------------------------------------------- |
| Draft (unsent) | All versions kept                                   |
| Sent           | Last 3 pre-send versions kept (for audit reference) |
| Deleted        | All draft versions deleted with the announcement    |

**What counts as a save:**

- Clicking "Save draft" explicitly
- Applying "Improve ✦" (creates a version before and after the AI edit)
- Any auto-save (every 2 minutes while the editor is open with unsaved changes)
- Submitting for approval (version locked at submission time)

Auto-save versions are labelled "(auto)" in the history and collapsed by default.
Explicit saves and "Improve ✦" versions are always shown.

**Collaboration — concurrent edits:**

If two operators open the same draft simultaneously:

- The second editor sees a banner: "Sarah is also editing this draft."
- On save, if the content has changed since the editor loaded it, a merge conflict
  view is shown: the operator's version on the left, the current version on the right.
- The operator chooses which version to keep, or manually merges.
- Real-time co-editing (Google Docs style) is Phase 4 — v1 uses optimistic locking
  with the conflict resolution UI above.

---

### 8.12 Email Designs

> Unit: DEV-179 (#749). Decision: ADR 0038.

An email can have its own look. People keep a library of **saved designs** for each Space, reuse them, copy them or start a new one. Everyone in the Space
sees the Space's designs; there is no default design and no organisation-wide sharing. Platforms other than email are not affected.

- **A design** holds a name, four colours (page behind the message, message background, buttons and links, text), the lettering (clean or classic), a logo,
  and a band at the top and at the bottom, each with text, an optional colour and an optional picture. A design is stored as data, never as HTML: the api
  builds the table-based HTML and the plain-text copy itself, and everything a person types is escaped.
- **Pictures** are uploaded to ChannelOps (PNG, JPG, GIF or WebP, up to 5 MB, checked by their contents and scanned when a scanner is set up). A design cannot
  point at a picture stored anywhere else.
- **The Designs page** (Email designs in the sidebar) lists the Space's designs. Choosing one shows its colours, lettering, logo and bands with a live
  preview at a computer and a phone width, with or without the confirmation button. Space Drafters and above make designs; the maker and Space Admins change
  or delete a design.
- **In the composer**, below the message, "Email design" offers the Standard look (nothing changes) and the Space's designs. Once one is chosen, a sign-off box
  appears: the sign-off is the sender's choice for this email, or none, and is never part of a design. "See how the email will look" shows the real email.
- **Pictures and sign-off.** Every picture uploaded for a design is kept in the Space's library ("Your pictures" on the Designs page). A picture field offers
  "Choose from your pictures" next to the upload button. Whoever uploaded a picture, and Space Admins, can remove it, unless a saved design or an email that is
  not sent yet uses it; the file itself stays in storage because a sent email may still show it. In the composer a sender can save the sign-off as their own,
  use it again later, or forget it. It belongs to the person and is never part of a design.
- **Blocks.** The Body tab of a design stacks blocks around the message: text, picture, button, a table of names, two or three columns, a dividing line and a
  space. Each can have a background colour, spacing and alignment, and can be moved up or down or removed. The message goes first unless a block places it. A
  table has up to 8 columns and 200 rows, a heading row and shaded rows as options, and is filled by typing, pasting from a spreadsheet or importing a CSV file;
  on a phone a table of more than 4 columns scrolls sideways. Other platforms receive a table as aligned text in a code block and a picture as its description
  and address. Every picture needs a description or a mark that it is decoration, and a button or link must start with http:// or https://.
- **The announcement keeps its own copy** of the design as chosen and the sign-off, so editing or deleting the saved design later does not change an email
  already drafted. A design replaces the Branded Reach logo, header and footer text for that email.
- **Size.** Gmail cuts off emails over about 102 KB. The preview warns from 90 KB, and a test send or a submit is refused over 100 KB with a plain message.
- **Sending.** The Preview of the email keeps the layout once with markers; the worker fills in each recipient's subject, message, organisation name and links,
  so merge fields, language versions, click tracking and confirmation links still work for each recipient.

## 9. Notifications — Operators Must Never Wonder What Happened

### 9.0 Bot and app requests

When a customer asks us to make a bot or app, staff are emailed (`ADMIN_NOTIFY_EMAIL`). When staff finish or reject the
request, the person who most recently joined the organisation is emailed with what to do next, or the reason.

### 9.1 Delivery Summary

After every send:

```
Subject: ✓ "v3.2 Upgrade" delivered to 21 of 22 channels

✓ 21 delivered:
  #partners-emea (Slack) · Partners WA Group (WhatsApp) · ... 19 more

⚠ 1 issue:
  EMEA Partners (Email) — 3 hard bounces (removed from list) [Review →]

WhatsApp note:
  6 recipients received a pre-approved template (no active session).
  Full message will be sent when they reply.
```

### 9.2 Notification Triggers

| Event                                          | Sent to                           |
| ---------------------------------------------- | --------------------------------- |
| Send succeeded (all channels)                  | Operator (opt-in)                 |
| Send failed on any channel                     | Operator — always                 |
| WhatsApp session template used                 | Operator — summary in send report |
| WhatsApp Meta verification approved            | Owner                             |
| SMS 10DLC registration approved                | Owner                             |
| Email hard bounce detected                     | Operator                          |
| Channel disconnected / token expired           | Owner + Admin                     |
| Health monitor trips                           | Owner + Admin                     |
| Approval pending (if approval mode on)         | Admin                             |
| Approval approved / rejected                   | Operator                          |
| Reminder deadline approaching                  | Operator                          |
| Channel quota at 80%                           | Owner                             |
| Trial expiring in 3 days                       | Owner                             |
| Annual plan renewing in 30 days                | Owner                             |
| Annual plan renewing in 7 days                 | Owner                             |
| Annual plan payment failed (retry pending)     | Owner                             |
| Annual plan payment failed (account read-only) | Owner                             |

Default: failures and important events only. Success notifications opt-in.

**Annual renewal failure — preventing surprise access loss:**

If an annual billing charge fails (expired card, insufficient funds), the account
does NOT go read-only immediately. We retry 3 times over 7 days. The Owner receives
an email on each failure with a direct link to update the payment method.

If all retries fail, the account switches to read-only mode (same as trial expiry —
channels stay connected, sending disabled). A final email explains what happened
and how to restore access. All scheduled sends that were queued during the read-only
period are held and fire as soon as the account is restored (within 1 hour of payment
clearing).

---

## 10. Multi-Tenancy Architecture

### 10.1 Tenant Isolation

```
org  (one billing account)
 ├── platform_connections   (Slack tokens, Telegram bot, WhatsApp BSP — org-wide)
 ├── partners               (named partner entities — org-wide registry)
 ├── users                  (org members, each with org_role + space memberships)
 ├── api_keys               (MCP server keys — org or Space scoped)
 ├── agent_triggers         (AI agent trigger rules — Space scoped)
 │
 └── spaces[]  (isolated operational contexts — §16)
      ├── space_members      (users + their role within this Space)
      ├── channels           (targets assigned to this Space)
      ├── announcements      (scoped to this Space; not visible outside)
      ├── variants           (one per platform per announcement)
      ├── delivery_log       (per-target send outcomes)
      ├── reminders          (recurring check-in messages)
      ├── monitored_messages (inbound messages from monitored channels)
      ├── routing_rules      (alert routing — Space scoped)
      └── alert_destinations (Slack ops channel, PagerDuty, Linear, webhook)
```

Every DB query on a tenant table includes the `org_id` filter (ADR 0017), and space-level access is
checked in the application. Database row-level security is a second lock, off until the owner sets `TENANT_RLS=on`:
customer requests then run as a role the policies apply to (ADR 0025). The application checks stay and are not replaced (ADR 0024). A user with access to Space A cannot read or write to Space B's rows
even if they share the same `org_id`, because the application refuses the request.

### 10.2 Database — Postgres (row-level security optional, ADR 0024, ADR 0025)

> **Table naming notes:**
> - `platform_connections` = an OAuth/credential record for one platform at org level (a Slack token, a Telegram bot, a WhatsApp BSP account). One org may have many.
> - `channels` = a specific Slack channel, Telegram group, WhatsApp group, etc. linked to a platform connection. This is what the user sends to.
> - `spaces` = operational contexts (defined in §16.10). Do not confuse with `platform_connections`.
> - The complete `audit_log` schema is in §16.10 (includes `space_id`, `target_type`, `ip_address`). The abbreviated form below is omitted to avoid duplication.

```sql
-- ─── IDENTITY & AUTH ──────────────────────────────────────────────────────

CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  password_hash   TEXT,                     -- NULL if SSO-only
  org_id          UUID NOT NULL REFERENCES orgs(id),
  org_role        TEXT,                     -- 'org_owner' | 'org_admin' | NULL (space-only)
  mfa_secret      TEXT,                     -- TOTP secret (encrypted at rest)
  mfa_enabled     BOOLEAN NOT NULL DEFAULT false,
  sso_provider    TEXT,                     -- 'google' | 'microsoft' | 'saml' | NULL
  sso_subject     TEXT,                     -- IdP subject identifier
  last_login_at   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deactivated_at  TIMESTAMPTZ,
  CONSTRAINT one_owner_per_org EXCLUDE (org_id WITH =) WHERE (org_role = 'org_owner' AND deactivated_at IS NULL)
);

-- ─── ORGANISATIONS ────────────────────────────────────────────────────────

CREATE TABLE orgs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  plan         TEXT NOT NULL DEFAULT 'trial',
  -- 'trial' | 'seat'
  display_name TEXT,           -- custom sender display name
  logo_url     TEXT,           -- used in email headers and invite pages
  trial_ends_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── PLATFORM CONNECTIONS ─────────────────────────────────────────────────
-- One record per platform credential at org level.
-- A Slack OAuth token, Telegram bot, WhatsApp BSP account, etc.
-- NOT the same as Spaces (operational contexts).

CREATE TABLE platform_connections (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id),
  platform    TEXT NOT NULL,
  -- 'slack' | 'teams' | 'telegram' | 'whatsapp' | 'discord' | 'email' | 'sms' |
  -- 'line' | 'viber' | 'google_chat' | 'mattermost' | 'rocketchat'
  name        TEXT NOT NULL,   -- e.g. "Acme Slack Workspace", "Main TG Bot"
  status      TEXT NOT NULL DEFAULT 'active',
  -- 'active' | 'pending' | 'pending_meta' | 'pending_10dlc' | 'disconnected'
  meta        JSONB,
  -- slack: {team_id, team_name, bot_user_id}
  -- telegram: {bot_id, bot_username, webhook_url}
  -- whatsapp: {phone_number, waba_id, bsp}
  -- mattermost/rocketchat: {server_url, version}
  -- sms: {phone_number, registration_status}
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
  -- Credentials (tokens, API keys) stored in AWS Secrets Manager, NOT here.
  -- Key: secrets/{org_id}/{platform}/{connection_id}
);

-- ─── PARTNERS ─────────────────────────────────────────────────────────────

CREATE TABLE partners (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     UUID NOT NULL REFERENCES orgs(id),
  name       TEXT NOT NULL,
  meta       JSONB,   -- {website, notes, crm_id}
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── CHANNELS ─────────────────────────────────────────────────────────────
-- One record per sendable channel (Slack channel, Telegram group, etc.).
-- Linked to a platform_connection and optionally to a partner.
-- Channel → Space assignment is in channel_space_assignments (§16.10).

CREATE TABLE channels (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES orgs(id),
  platform_connection_id UUID NOT NULL REFERENCES platform_connections(id),
  partner_id            UUID REFERENCES partners(id),
  platform              TEXT NOT NULL,
  external_id           TEXT NOT NULL,  -- Slack channel ID, Telegram chat_id, etc.
  name                  TEXT NOT NULL,
  env                   TEXT NOT NULL DEFAULT 'live',
  -- 'live' (sends to real partners) | 'test' (sends to operator only)
  monitor               BOOLEAN NOT NULL DEFAULT false,
  -- true = "See partner replies" is enabled for this channel
  send_only             BOOLEAN NOT NULL DEFAULT false,
  -- true = invite page shows send-only variant; false = monitoring-enabled variant
  noise_threshold       TEXT NOT NULL DEFAULT 'balanced',
  -- 'strict' | 'balanced' | 'permissive'
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, platform, external_id)
);

CREATE TABLE channel_health (
  channel_id      UUID PRIMARY KEY REFERENCES channels(id),
  status          TEXT NOT NULL DEFAULT 'connected',
  -- 'connected' | 'disconnected' | 'pending'
  last_checked_at TIMESTAMPTZ,
  disconnected_at TIMESTAMPTZ
);

-- ─── ANNOUNCEMENTS ────────────────────────────────────────────────────────

CREATE TABLE announcements (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id),
  space_id    UUID NOT NULL REFERENCES spaces(id),
  title       TEXT NOT NULL,
  source      TEXT NOT NULL,   -- operator-authored Markdown (source of truth)
  status      TEXT NOT NULL DEFAULT 'draft',
  -- 'draft' | 'pending_approval' | 'scheduled' | 'sending' | 'sent' | 'failed' | 'cancelled'
  send_at     TIMESTAMPTZ,     -- NULL = send immediately on approval
  audience    TEXT,            -- comma-separated tags for filtering (deprecated; prefer channel targeting)
  created_by  UUID NOT NULL REFERENCES users(id),
  approved_by UUID REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Per-platform rendered versions of an announcement
CREATE TABLE variants (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  platform        TEXT NOT NULL,
  payload         JSONB NOT NULL,  -- {title, text} — or platform-specific structure
  UNIQUE (announcement_id, platform)
);

-- Per-channel send outcome
CREATE TABLE delivery_log (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  channel_id      UUID NOT NULL REFERENCES channels(id),
  status          TEXT NOT NULL DEFAULT 'pending',
  -- 'pending' | 'sent' | 'failed' | 'skipped'
  sent_at         TIMESTAMPTZ,
  error           TEXT,   -- why it failed; on a 'sent' row, a plain-language note that part did not arrive (an attachment)
  message_id      TEXT,   -- platform message ID (for threading, ack tracking)
  attempt_count   INT NOT NULL DEFAULT 0,
  UNIQUE (announcement_id, channel_id)
);

-- ─── SUPPRESSION ──────────────────────────────────────────────────────────

CREATE TABLE block_list (
  -- UI label: "Block list" (not "suppression list")
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     UUID NOT NULL REFERENCES orgs(id),
  identifier TEXT NOT NULL,   -- email, phone, Telegram @username, etc.
  platform   TEXT,            -- NULL = block on all platforms
  reason     TEXT,            -- 'unsubscribe' | 'bounce' | 'manual' | 'stop'
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, identifier, platform)
);

-- ─── PLATFORM-SPECIFIC ────────────────────────────────────────────────────

CREATE TABLE whatsapp_sessions (
  org_id       UUID NOT NULL REFERENCES orgs(id),
  recipient_id TEXT NOT NULL,   -- WhatsApp number
  last_reply_at TIMESTAMPTZ,    -- NULL = no active session
  PRIMARY KEY (org_id, recipient_id)
);

CREATE TABLE whatsapp_templates (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     UUID NOT NULL REFERENCES orgs(id),
  name       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'pending',
  -- 'pending' | 'approved' | 'rejected'
  content    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE email_health (
  org_id     UUID NOT NULL REFERENCES orgs(id),
  address    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'active',
  -- 'active' | 'bounced' | 'unsubscribed'
  last_event TEXT,
  updated_at TIMESTAMPTZ,
  PRIMARY KEY (org_id, address)
);

-- ─── MISC / SHARED ────────────────────────────────────────────────────────

CREATE TABLE org_labels (
  id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id  UUID NOT NULL REFERENCES orgs(id),
  name    TEXT NOT NULL,
  color   TEXT
);

-- API health check monitors (§11.6 — "for technical teams")
CREATE TABLE api_health_monitors (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id),
  channel_id      UUID REFERENCES channels(id),  -- NULL = internal ops watch
  partner_id      UUID REFERENCES partners(id),
  provider        TEXT,   -- 'statuspage' | 'atlassian' | 'json' | 'http'
  endpoint_url    TEXT,
  check_config    JSONB,  -- auth method, check type, field, threshold, etc.
  interval_mins   INT NOT NULL DEFAULT 5,
  last_status     TEXT,
  last_checked_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── RLS ──────────────────────────────────────────────────────────────────
-- Applied to every table. Pattern shown once; same policy on all tables.

ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
CREATE POLICY org_isolation ON announcements
  USING (org_id = current_setting('app.current_org_id')::UUID);

-- Space-level isolation for space-scoped tables (announcements, variants, delivery_log):
CREATE POLICY space_isolation ON announcements
  USING (
    space_id IN (
      SELECT space_id FROM space_members
      WHERE user_id = current_setting('app.current_user_id')::UUID
    )
    OR EXISTS (
      SELECT 1 FROM users
      WHERE id = current_setting('app.current_user_id')::UUID
        AND org_role IN ('org_owner', 'org_admin')
        AND org_id = announcements.org_id
    )
  );
-- (same pattern for all space-scoped tables)

-- audit_log is defined in §16.10 (complete schema with space_id, ip_address, etc.)
```

### 10.3 Limits — Seats and Credits Only

The only limits are seats and credits. There is no cap on channels, partners, Spaces or
team members. Single sign-on (SSO), SCIM and a custom domain are open to every customer (ADR 0020, 0029).

- A **seat** is a person in the org with a login who is not deactivated. A pending invite
  is not a seat until it is accepted. One service (`services/seats.ts`) counts seats.
- **Credits** pay for what costs money per use: email, SMS, WhatsApp, Line, Viber and AI.
  Each seat has a wallet per credit type. Staff set the price per seat, the monthly
  allowance, the credits one send costs and the credit packs in the admin app, with no
  deploy. Every change is audited (§14.1).
- Adding a member never fails because of a cap. It creates or changes a billed seat.
- A plan is `trial` or `seat`. There is no plan-gated feature: the custom domain was the last and is now
  open to everyone, and `services/plan-access.ts` is deleted.


### 10.4 Secrets

```
AWS Secrets Manager
Key:   secrets/{org_id}/{platform}/{connection_id}
Value: encrypted token / API key / BSP credentials
```

Credentials are NEVER stored in the database. The `platform_connections` table
stores metadata (platform name, status, display name). The actual token lives
only in Secrets Manager, fetched at dispatch time.

### 10.5 Hosted Scheduler — Rate Limiting Per Platform

The dispatcher respects platform-level rate limits. A customer with 250 channels
sending one announcement does not hit a rate limit wall.

```
BullMQ jobs with per-platform rate limiters:

  slack:      1 msg/sec per channel    (Slack API limit)
  teams:      no enforced limit        (throttle at 30 req/10s per app)
  telegram:   1 msg/sec per chat       (30/sec global — we queue per chat)
  whatsapp:   80 msg/sec via Twilio    (high throughput — rarely an issue)
  email:      100/sec (SendGrid plan)  (split into batches)
  sms:        1/sec per long code      (or 500/sec for short code)
  line:       1,000 msg/min            (well within typical use)

Dispatcher queues per-platform and respects limits transparently.
250-channel sends complete in under 5 minutes on the slowest platform (SMS long code).

**Slack reaction polling at scale:**

The `reaction-poll` job checks for ✅ reactions on every active ack/reminder message
across all Slack channels (2.5-min interval). At 250 monitored Slack channels,
this is 250 API calls per 2.5 minutes = 100 calls/min. Slack's tier 3 rate limit
is ~50+ req/min per workspace but varies. At high channel counts, reaction polling is **batched
per workspace** (one API call returns all reactions for all channels in that workspace
if the calls are spread across the 2.5-min window). Customers with many channels
across a single workspace are more efficient than those spread across many workspaces.
If polling approaches workspace-level rate limits, the interval automatically extends
to 5 minutes for that workspace with a dashboard note.
```

Additional scheduler jobs:
```
  { type: 'tick',           orgId }  — every 30s
  { type: 'classify',       orgId, msgIds }
  { type: 'health-poll',    orgId }  — partner_monitors
  { type: 'channel-health', orgId }  — detects disconnections (all platforms)
  { type: 'reaction-poll',  orgId }  — Slack/Mattermost ✅ ack polling
  { type: 'wa-session',     orgId }  — WhatsApp session expiry tracking
  { type: 'wa-status',      orgId }  — polls Meta approval status
  { type: 'sms-status',     orgId }  — polls 10DLC registration status
  { type: 'email-bounce',   orgId }  — syncs bounce events from SendGrid
  { type: 'ack-followup',  orgId, configId }  — sends follow-up to non-responders on interval
  { type: 'ack-deadline',  orgId, configId }  — fires at deadline; sends summary; stops reminders
```

---

### 10.6 Retry Policy — Failed Sends, Backoff, and Circuit Breakers

When a send to a channel fails, the product does not silently discard it or
immediately retry in a tight loop. The retry policy balances persistence against
noise and respects platform rate limits.

**Retry schedule (exponential backoff):**

```
Attempt 1 — immediate (first try at send time)
Attempt 2 — 2 minutes after failure
Attempt 3 — 10 minutes after failure
Attempt 4 — 1 hour after failure
Attempt 5 — 6 hours after failure
—— permanent failure — marked as FAILED, operator notified ——
```

Five attempts over approximately 7 hours. After the fifth failure, the send
is marked permanently failed and the operator is notified with the reason
and a manual retry option. Manual retry resets the counter and begins again
from attempt 1.

**Error classification — what triggers retry vs what does not:**

| Error                          | Retried                               | Reason                                                    |
| ------------------------------ | ------------------------------------- | --------------------------------------------------------- |
| HTTP 429 Too Many Requests     | Yes — after platform-specific backoff | Transient                                                 |
| HTTP 5xx Server Error          | Yes — on schedule                     | Transient                                                 |
| Network timeout                | Yes — on schedule                     | Transient                                                 |
| HTTP 401 Unauthorized          | No — immediately permanent            | Token expired/revoked; retry is useless without reconnect |
| HTTP 403 Forbidden             | No                                    | Bot removed from channel; retry is useless                |
| HTTP 404 Not Found             | No                                    | Channel deleted; no point retrying                        |
| Invalid payload (4xx non-auth) | No                                    | Bug in content — retry would keep failing                 |

When a non-retryable error occurs, the operator is notified immediately rather
than waiting for retry attempts to exhaust.

**Circuit breaker — repeated failures across a channel:**

If the same channel fails more than 3 times in 24 hours across different sends,
the circuit breaker trips:

```
⚠ TechPartners Slack (#tech-updates) has failed 3 times in the last 24 hours.

  Monitoring suspended. The channel may be disconnected.

  [Check channel status →]   [Reconnect →]   [Dismiss and keep trying]
```

While the circuit is open, new sends to this channel are held (not dropped)
and the operator is notified. Sends are released when the operator reconnects
or manually dismisses the circuit. A channel-health job (§10.4 scheduler) runs
proactively to catch disconnections before a send is attempted.

**Retry UI:**

```
Announcements → "SDK v4 Upgrade" → Delivery log

  TechPartners Telegram   ✓ Delivered  12 Nov 09:00
  FastCo Slack            ✓ Delivered  12 Nov 09:00
  GlobalCo WhatsApp       ✗ Failed     12 Nov 09:00  [Retry now →]
                           Reason: HTTP 429 — rate limit; retry 4 of 5 in 47 min
  Acme Corp Email         ✗ Permanent  12 Nov 09:00  [Retry →]
                           Reason: 401 Unauthorized — token revoked
                           [Reconnect email →]
```

A "Retry all failed" button retries all retryable channels simultaneously.
Permanent failures require the operator to reconnect the channel before retrying.

---

## 11. Routing Layer — Where Partner Messages Go

> **Language note:** In the customer-facing UI, "monitoring" is called **"See partner replies"**
> and "ops alerts" are called **"partner messages."** These technical terms are used in this PRD
> for precision but must not appear in the product UI. See §45 for the full language guide.

### 11.1 Supported Destinations (v1)

| Destination            | Created as               | Reply to partner                      | Resolve trigger           |
| ---------------------- | ------------------------ | ------------------------------------- | ------------------------- |
| **Slack channel**      | Block Kit message        | "Reply to partner" modal button       | ✅ reaction or card button |
| **Teams channel**      | Adaptive Card            | Card "Reply" button → modal           | Card button               |
| **Linear**             | Issue                    | Comment tagged `[customer-reply]`     | Issue closed              |
| **Jira**               | Ticket                   | Comment with `[customer-reply]` label | Issue resolved            |
| **PagerDuty**          | Incident                 | — (escalation only, no reply)         | Acknowledged              |
| **Discord**            | Embed                    | "Reply" button → modal                | ✅ reaction or button      |
| **Telegram ops group** | Message + inline buttons | "Reply" button → text prompt          | Button tap                |
| **WhatsApp ops group** | Interactive message      | "Reply" button                        | Button tap                |
| **Email**              | HTML email               | Reply to the notification email       | Reply or link click       |
| **Webhook**            | POST JSON                | POST to `/api/v1/alerts/:id/reply`    | POST to resolve endpoint  |

---

### 11.2 See Partner Replies — Enable/Disable per Channel

*(Internal name: message monitoring. UI label: "See partner replies.")*

This feature is **off by default** for every channel. Operators turn it on only for
channels where partner questions, status updates, or escalations are expected. Most
channels are announcement-only and do not need it.

**Turning it on:**

```
Channels → BlockPartners Telegram Group → Settings

  Partner replies
  ──────────────────────────────────────────────
  [✓] See messages from partners in this channel

  When a message comes in:
  → AI reads it (question / issue / status update / off-topic)
  → Questions and issues are sent to: [#partner-messages (Slack) ▾]

  Off-topic messages (greetings, reactions) are quietly ignored.
  The bot's own messages are never read.

  [Save →]
```

This updates the channel's `monitor = true` flag. The invite page variant
automatically switches to the "monitoring enabled" version (§5.12) — the honest
description for the external admin is updated to reflect that messages are read.

**What gets classified vs what gets ignored:**

| Message type                      | AI decision | What operator sees                            |
| --------------------------------- | ----------- | --------------------------------------------- |
| Technical question / error report | `question`  | Routed to partner messages destination        |
| Outage report / incident          | `incident`  | Routed with elevated priority                 |
| Status update from partner        | `status`    | Routed if routing rule matches                |
| Confirmation / "done" reply       | `ack`       | Recorded against confirmation tracking config |
| Greeting / casual chat            | `noise`     | Ignored                                       |
| Bot's own message                 | —           | Never recorded or classified                  |

Noise threshold is configurable: a slider from "strict" (only definite questions
surfaced) to "permissive" (anything non-trivial surfaced). Default: balanced.
Operators adjust it if they're getting too many false positives or missing things.

**Partner reply history (what was received and how it was classified):**

```
Channels → BlockPartners Telegram Group → Activity

Last 7 days:  12 messages received
  8 ignored     3 questions (sent to team)    1 issue (sent to team)

Recent:
  ✓ "getting error 0x4A2..." → question → sent to #partner-messages
  — "thanks for the update" → off-topic → ignored
  ⚠ "service down since 3am" → issue → sent to #partner-messages (priority)
```

Operators can override a classification after the fact: if an ignored message was
actually important, they can manually reclassify and route it.

**AI classification quality — confidence scores and fallback:**

Every classification carries a confidence score (0–100). The score drives two
decisions:

| Confidence | Classification action      | What operator sees                                          |
| ---------- | -------------------------- | ----------------------------------------------------------- |
| ≥ 80       | Auto-classified and routed | Standard ops alert card                                     |
| 50–79      | Classified but flagged     | Ops alert card + "Low confidence — please verify" badge     |
| < 50       | Held for review            | Held queue in the ops dashboard; not routed until confirmed |

The held queue is accessible at **Settings → Monitoring → Held for review**.
Operators classify each held message manually (one click per message). Bulk
classify is available for known noise patterns.

**What happens when the AI API is unavailable:**

If the classification AI call fails (API outage, network error, quota exhausted):
- The message is recorded to `monitored_messages` normally
- `classification` is set to `null`, `status` is set to `pending`
- The scheduler retries classification every 5 minutes for up to 2 hours
- After 2 hours without a successful classification, the message is placed in
  the held queue with a "Classification unavailable — manual review required" label
- Operators are notified via the ops notification channel: "AI classifier is down —
  N messages queued for manual review"

No message is silently dropped. The fallback is always human review.

**Feedback loop — how operator reclassifications improve accuracy:**

When an operator reclassifies a message (e.g. changes "noise" to "question"):

1. The reclassification is recorded against the `monitored_messages` row
   with `reclassified_by` and `reclassified_at`
2. The reclassification event is sent to the classifier as a correction example
   (few-shot context for the next classification prompt in this org)
3. The channel's classification stats are updated:
   `false_noise_rate` and `false_positive_rate` are recomputed

Operators can see classification accuracy per channel:

```
Channels → BlockPartners Telegram Group → Monitoring → Classification accuracy

  Last 30 days:
  Messages classified:    47
  Operator corrections:   3   (6.4% correction rate)
    2 × noise → question
    1 × question → noise

  False noise rate:  4.3%  (questions classified as noise)
  False positive:    2.1%  (noise routed as questions)

  [Adjust noise threshold →]
```

The noise threshold slider moves all borderline decisions — lowering it reduces
false positives at the cost of more false negatives and vice versa. Org-level
correction history guides the recommended threshold setting.

---

### 11.3 Bidirectional Reply — Responding from the Ops Channel

**The core behaviour:** when a team member responds to a partner question in the
ops destination (Slack, Teams, Telegram ops group, etc.), the reply is sent back
to the partner's original channel — in the thread where the question was asked.

This closes the loop without the team member switching applications or copying
text between windows.

**What the ops alert card looks like (Slack ops channel):**

```
⚠ QUESTION — BlockPartners Telegram Group
────────────────────────────────────────────────────────
"Hi, we completed the upgrade but getting error code 0x4A2 on startup.
 Can you advise?"
— @blockpartner_alice  ·  BlockPartners Telegram Group  ·  12 Nov 14:23

Partner: BlockPartners Ltd
Tags:    [enterprise] [eu-west]

[✅ Resolve]   [↩ Reply to partner]   [Assign →]   [→ Create Linear issue]
────────────────────────────────────────────────────────
```

Clicking "Reply to partner" opens a Slack modal:

```
Reply to BlockPartners Telegram Group
──────────────────────────────────────────────────────
Responding as: Acme Corp Comms (via @ChannelOpsBot)

  ┌────────────────────────────────────────────────┐
  │ Hi, error 0x4A2 is a config issue — please   │
  │ check your bridge settings:                   │
  │ docs.example.com/0x4A2                        │
  └────────────────────────────────────────────────┘

  [Cancel]   [Send to BlockPartners Telegram →]
──────────────────────────────────────────────────────
```

After sending:
- The reply is posted to the BlockPartners Telegram group, **as a reply to the
  original message** (Telegram reply threading)
- The ops card in Slack updates:

```
⚠ QUESTION — BlockPartners Telegram Group   [✓ REPLIED]
────────────────────────────────────────────────────────
14:23 @blockpartner_alice: "getting error 0x4A2 on startup"
14:31 Sarah (you) → partner: "Hi, error 0x4A2 is a config issue..."
14:35 @blockpartner_alice: "Thanks, that fixed it!"   [new]

[✅ Resolve]   [↩ Reply again]
────────────────────────────────────────────────────────
```

The card shows the full conversation thread so far. New partner messages that
arrive as replies to the same thread are automatically added to the card.

**Internal notes vs partner replies — critical distinction:**

Thread replies typed directly under the ops card are **internal by default** —
they are NOT sent to the partner. This prevents accidental exposure of internal
team discussion.

```
[Internal note — not sent to partner]
You:   "check with @bob if this is a known issue before replying"
Bob:   "yes — known config bug in v3.1.9, send the link"
```

Only replies sent via the "Reply to partner" button/modal are transmitted. The
distinction is visually clear in the card.

**Reply threading — how the reply lands per platform:**

| Partner platform         | How reply appears                                            |
| ------------------------ | ------------------------------------------------------------ |
| Telegram                 | Reply to the original message (reply_to_message_id) — quoted |
| WhatsApp                 | New message in the group (WhatsApp API has no reply threading in broadcasts) |
| Slack                    | Thread reply under the original message                      |
| Discord                  | Reply to the original message (mentions it)                  |
| Teams                    | Reply in the channel thread                                  |
| Google Chat              | Reply in the Space thread                                    |
| Email                    | Reply in the same email thread (Re: original subject)        |
| Mattermost / Rocket.Chat | Reply in the post thread                                     |
| Line / Viber             | New message (no reply API on these platforms)                |

**Reply attribution — what the partner sees:**

```
Acme Corp Comms:   Hi, error 0x4A2 is a config issue...
```

The reply is always from the bot, attributed to the org. The team member who
wrote it is shown in the ops card only (internal). A branded bot (not built yet) would show
the org's own bot name.

**Reply from Linear / Jira (ticket-based destinations):**

When a Linear issue or Jira ticket is created for a partner question, team members
work the issue normally. To send a comment to the partner, they add the label
`[customer-reply]` to the comment:

```
Linear issue — "BlockPartners: error 0x4A2"
──────────────────────────────────────────────
[Internal] Sarah: "checking with Bob"
[Internal] Bob: "known bug, send the docs link"
[customer-reply] Sarah: "Hi, error 0x4A2 is a config issue — docs.example.com/0x4A2"
                        ↑ this one is sent to partner channel
```

ChannelOps receives the webhook from Linear/Jira, reads the `[customer-reply]`
label, and sends the comment text to the partner's original channel.

**Marking resolved:**

Resolved means "this question has been answered and no further action is needed."
It does NOT automatically send anything to the partner.

```
[✅ Resolve]  →  card state changes to "RESOLVED"
                 partner channel receives nothing (optional: send closing message)
```

Optional closing message (configurable per org):
```
"Your question in [group name] has been marked as resolved by Acme Corp Comms.
 Reply here if you need further assistance."
```

Default: off. Some teams prefer to not send closing messages as it generates noise.

**What the ops channel looks like with multiple active alerts:**

```
#ops-alerts  ——  ChannelOps
─────────────────────────────────────────────────────────────────
⚠ QUESTION   BlockPartners TG        [OPEN]      14:23  ↩ Reply
⚠ INCIDENT   FastCo WA Group         [OPEN]      13:51  ↩ Reply
✓ QUESTION   Acme Corp Slack         [RESOLVED]  11:04
⚠ QUESTION   TechBuilders Email      [OPEN]      09:12  ↩ Reply
─────────────────────────────────────────────────────────────────
Filter:  [All ▾]  [Partner ▾]  [Platform ▾]  [Status ▾]
```

Operators filter by partner, platform, or status. Resolved items collapse to save
space. Clicking any row expands the full conversation card.

**AI-assisted reply drafting:**

When a team member opens "Reply to partner," the reply modal shows an AI-generated
draft based on the partner's question and any internal notes on the conversation.
The team member edits, approves, or discards it — they always send deliberately.

```
Reply to BlockPartners Telegram Group
──────────────────────────────────────────────────────
Responding as: Acme Corp Comms (via @ChannelOpsBot)

✦ Suggested reply (based on the question and your docs):
┌────────────────────────────────────────────────────┐
│ Hi, error 0x4A2 is a known configuration issue    │
│ with v3.1.9. The fix is documented at:            │
│ docs.example.com/errors/0x4A2                     │
│                                                   │
│ Let us know if you need further help.             │
└────────────────────────────────────────────────────┘

[Use this draft]   [Edit draft]   [Write my own]

──────────────────────────────────────────────────────
```

Clicking "Use this draft" populates the reply field. The team member can edit
before sending. "Write my own" clears the field and focuses it.

The AI draft is generated using the question text, the conversation thread so far,
and (if connected) relevant documentation from the org's linked knowledge base.
The draft is suggested, never auto-sent. Customers can connect their
own documentation sources (Notion, Confluence, Linear) for context-aware drafts.

If the AI cannot generate a useful draft (question is too ambiguous, or knowledge
base has no relevant content), the field is left blank with a note:
`"No confident suggestion — write your own reply."` No draft is better than a
wrong draft.

**Email replies — as built (ADR 0037):**

A reply to an announcement email reaches ChannelOps through the email provider, not through a mailbox we run. The
provider holds the receiving record and posts each message to `POST /webhooks/email/:provider`. The api checks the
signature first, then fetches and stores the message.

| Header        | Value set by ChannelOps                                    | Purpose                                  |
| ------------- | ---------------------------------------------------------- | ---------------------------------------- |
| `Reply-To`    | `r+<token>@<reply domain>` (22-character random token)     | Routes the reply to its thread           |
| `Message-ID`  | Generated per send                                         | Canonical ID for threading               |
| `In-Reply-To` | Original `Message-ID`                                      | Tells email clients this is a reply      |
| `References`  | Accumulated `Message-ID` chain                             | Full thread history for email clients    |

- **Reply domain.** A customer whose sending domain is verified can switch on replies on their own address
  (`replies.<their domain>`, two DNS records); otherwise replies arrive on the shared address set in
  `INBOUND_EMAIL_DOMAIN`. Only an Org Owner or Org Admin sets this up.
- **Shown as a conversation** only when the channel is set to see partner replies and is connected. Any other reply is
  kept as an inbound email and costs nothing.
- **Cost.** A reply written by a person and shown as a conversation costs one email credit (the `inbound` rate,
  set by staff). Automatic answers (out of office, bounces) cost nothing. The payer is the payer of the announcement,
  or the organisation reserve when that person has left. A charge may take a balance below zero.
- **Refused.** An email to an address we never made, or one that fails the sender check (DMARC), is turned away. A repeat delivery is ignored and a bad webhook signature is answered with an error; neither is listed. Staff see
  the message id, time and reason only (Rejected replies in the admin app); no sender, subject or text is kept.
- **Files.** Each attachment is scanned by ClamAV (`CLAMAV_HOST`, `CLAMAV_PORT`). Only clean files are kept: at most ten,
  10 MB together, and only when storage is set up. A file with a virus, one that is too large or unsafe, or one that
  could not be checked is listed with a plain note and never offered for download.
- **Reply view.** The conversation shows the subject, a tag for an automatic reply or a different sending address, the
  files, and the earlier messages in a fold that is closed at first (shown as plain text, never as HTML).
- **Quoted history.** Only the new text above the first quote marker is the message; the rest is kept under
  "Earlier messages".

**Settings → Email replies** (Org Owner and Org Admin):

```
Our address            r+…@replies.channelops.example   (replies arrive here by default)
acme.com               On our address       [Use your own address]
                       Add the records in the table, then check again.
                       Type  Name                 Value
                       MX    replies.acme.com     …
                       TXT   replies.acme.com     …        [Check again]
acme.com               On your own address  Last reply 27 Dec 2026
```

---

### 11.4 Monitoring — Database Schema Additions

```sql
-- Monitored message record (one per inbound message)
-- (existing table, shown with key columns)
CREATE TABLE monitored_messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id),
  target_id       UUID NOT NULL REFERENCES targets(id),
  message_id      TEXT NOT NULL,         -- platform message ID
  reply_to_id     TEXT,                  -- platform ID of message being replied to (threading)
  sender_id       TEXT NOT NULL,         -- platform user ID / @username
  content         TEXT NOT NULL,
  received_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  classification  TEXT,                  -- 'question'|'incident'|'status'|'ack'|'noise'
  classified_at   TIMESTAMPTZ,
  routed_at       TIMESTAMPTZ,
  status          TEXT NOT NULL DEFAULT 'pending',
  -- 'pending'|'classified'|'routed'|'replied'|'resolved'|'ignored'
  UNIQUE (target_id, message_id)
);

-- Alert conversation thread (groups a question + all replies)
CREATE TABLE alert_conversations (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id),
  root_message_id UUID NOT NULL REFERENCES monitored_messages(id),
  partner_id      UUID REFERENCES partners(id),
  status          TEXT NOT NULL DEFAULT 'open',
  -- 'open' | 'replied' | 'resolved'
  assigned_to     UUID REFERENCES users(id),
  ops_ref         JSONB,
  -- {'type':'slack','channel':'C123','ts':'1234.567'} — the ops card location
  resolved_at     TIMESTAMPTZ,
  resolved_by     UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Each reply sent from ops to partner
CREATE TABLE alert_replies (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES alert_conversations(id),
  org_id          UUID NOT NULL REFERENCES orgs(id),
  sent_by         UUID NOT NULL REFERENCES users(id),   -- team member who wrote it
  content         TEXT NOT NULL,
  target_id       UUID NOT NULL REFERENCES targets(id), -- partner channel reply went to
  platform_msg_id TEXT,                                 -- message ID in partner channel
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  status          TEXT NOT NULL DEFAULT 'sent'          -- 'sent' | 'failed'
);
```

---

### 11.5 Monitoring — API Routes

```
-- Monitoring / conversations
GET    /conversations                        list open conversations (with filters)
GET    /conversations/:id                    full conversation: messages + replies
POST   /conversations/:id/reply              send reply to partner channel
PATCH  /conversations/:id/resolve            mark resolved (optional closing message)
PATCH  /conversations/:id/assign            assign to a team member
POST   /conversations/:id/reclassify        override AI classification
POST   /conversations/:id/internal-note     add internal note (not sent to partner)

-- From ticket systems (inbound webhooks)
POST   /webhooks/linear                      Linear issue comment → customer-reply route
POST   /webhooks/jira                        Jira comment → customer-reply route
```

---

### 11.6 API Health Checks — Overview

> **UI label: "API health checks"** (not "endpoint health monitoring").
> This feature is clearly positioned as a tool for technical teams — engineers
> and DevOps who monitor partner APIs and integration endpoints. It is surfaced
> in Settings under **"API health checks — for technical teams"** and is not
> shown in the primary onboarding flow for non-technical users.
>
> **Critical naming distinction:**
> - **"See partner replies"** (§11.2) = reading messages that partners send in a chat channel. Non-technical. No setup beyond a toggle.
> - **"API health checks"** (§11.6) = polling an HTTP endpoint for uptime/error rates. Technical. Requires a URL and optional auth configuration.
>
> These two features live in completely different parts of Settings and must never
> be described together in onboarding or help copy. A non-technical operator should
> never accidentally find themselves on the API health checks setup screen.

Beyond reading inbound messages from partner channels, operators often need to
watch external HTTP endpoints — status APIs, health checks, data feeds — and alert
the right people when something goes wrong. A partner's order processing API
returning elevated error counts, a fulfilment service responding with 500s, a
custom health endpoint going silent: all of these belong in the same alert routing
system as the rest of the product.

**What this is:**

Operators configure any HTTP endpoint: a URL, how to call it (GET or POST), how
to authenticate (bearer token, API key, basic auth, custom headers, query params),
and what "healthy" means (status code, field value, threshold, text match, response
time). The scheduler polls the endpoint on a configured interval. When the check
fails, an alert fires. When it recovers, a recovery notification fires. All alerts
route through the same destination system as inbound message alerts — ops channel,
partner channel, or both.

**Supported response formats:**

The response body is parsed according to the `Content-Type` returned by the
endpoint. Format-specific check types (field inspection, path extraction) are only
available once a test poll has confirmed the format. Status code and response time
checks are always available regardless of format.

| `Content-Type`                   | Parsed as | Field check syntax                                           |
| -------------------------------- | --------- | ------------------------------------------------------------ |
| `application/json`               | JSON      | Dot-notation path: `data.status`, `result[0].count`          |
| `application/xml`, `text/xml`    | XML       | XPath expression: `//status/text()`, `/response/data/@error_count` |
| `text/plain`, `text/html`, other | Raw text  | Regex or exact string match against the full body            |
| Any                              | —         | Status code and response time checks always available        |

When the operator runs "Test now" for the first time, the scheduler reads the
`Content-Type` header and stores it against the monitor. The check builder then
surfaces only the check types that are valid for that format — an XML endpoint
never shows JSON field options, and vice versa. The operator can override the
detected format if the endpoint returns a wrong or missing `Content-Type`.

**What it is not:**

This is not a general-purpose uptime monitor. It is a partner-context health
checker: each endpoint is mapped to a specific partner (or left as an internal
ops watch), and alerts carry that context — "TechPartners' order error rate is
23% (threshold: < 5%)" rather than "endpoint returned 200 but field value was
unexpected." The distinction is intentional: operators configure these checks
because they need to notify the right partner team, not just log a metric.

**Supported authentication methods:**

| Method          | How it works                                          |
| --------------- | ----------------------------------------------------- |
| None            | No authentication header                              |
| Bearer token    | `Authorization: Bearer <token>`                       |
| API key header  | Any custom header name + value (e.g. `X-API-Key`)     |
| Basic auth      | Username + password → `Authorization: Basic <base64>` |
| Query parameter | Any param name + value appended to the URL            |
| Custom headers  | One or more arbitrary key-value headers               |

**Supported check types:**

_Format-agnostic (always available):_

| Check                  | Description                                         | Example                     |
| ---------------------- | --------------------------------------------------- | --------------------------- |
| HTTP status in range   | Pass if response code is between min and max        | 200–299 = healthy           |
| Response body contains | Pass if the response body includes a literal string | `"healthy"`, `"status: ok"` |
| Response time          | Pass if the request completes within N ms           | `< 3000ms`                  |

_JSON (`application/json`) — scalar fields:_

| Check                | Description                                         | Example                  |
| -------------------- | --------------------------------------------------- | ------------------------ |
| JSON field equals    | Pass if a dot-notation field matches an exact value | `data.status == "ok"`    |
| JSON field threshold | Pass if a numeric field satisfies a comparison      | `data.error_rate < 0.05` |
| JSON field exists    | Pass if the field is present and non-null           | `data.transaction_id`    |

_JSON (`application/json`) — arrays and collections:_

Many real APIs return arrays of objects — a list of services, a set of orders,
a page of results. These checks let operators write conditions that evaluate
**across the entire array** without writing code or query language. The operator
picks the array from a dropdown (auto-detected from the test response), then builds
a sub-condition against the fields inside each item.

| Check                   | Description                                                  | Example                                       |
| ----------------------- | ------------------------------------------------------------ | --------------------------------------------- |
| Array: any item matches | Pass if **at least one** item in the array satisfies the sub-condition — FAIL otherwise | Any service has `error_count >= 10`           |
| Array: all items match  | Pass if **every** item in the array satisfies the sub-condition — FAIL if any item fails | All services have `status == "ok"`            |
| Array: none match       | Pass if **no** item satisfies the sub-condition              | No jobs have `severity == "critical"`         |
| Array: count threshold  | Pass if the **count of matching items** satisfies a numeric comparison | More than 2 services have `error_count >= 10` |
| Array: length threshold | Pass if the **total array length** satisfies a numeric comparison | `failed_jobs` array has length > 0            |
| Array: specific item    | Evaluate a sub-condition against a **single item at a given index** | `services[0].status == "ok"`                  |

Sub-conditions on array items support the same operators as scalar field checks:
equals, not-equals, greater-than, less-than, contains, exists. Arrays of primitives
(strings, numbers) are also supported — the sub-condition is applied directly to
each element value.

_XML (`application/xml`, `text/xml`):_

XPath 1.0 handles repeated elements natively. The checks below cover both scalar
node reads and collection-level conditions.

| Check                 | Description                                                | Example                                    |
| --------------------- | ---------------------------------------------------------- | ------------------------------------------ |
| XPath value equals    | Pass if an XPath expression resolves to an exact value     | `//status/text() == "ok"`                  |
| XPath value threshold | Pass if an XPath numeric result satisfies a comparison     | `//data/@error_count < 10`                 |
| XPath node exists     | Pass if the XPath expression matches at least one node     | `//job[@id]`                               |
| XPath count threshold | Pass if the count of matching nodes satisfies a comparison | `count(//service[error_count >= 10]) == 0` |

_Plain text / HTML (`text/plain`, `text/html`, unrecognised):_

| Check                | Description                                               | Example                       |        |
| -------------------- | --------------------------------------------------------- | ----------------------------- | ------ |
| Regex match          | Pass if the body matches a regular expression             | `^OK$`, `errors:\s*0\b`       |        |
| Exact match          | Pass if the full body equals a string exactly             | `"healthy"`                   |        |
| Line: any matches    | Pass if **at least one line** in the body matches a regex | Any line starts with `ERROR:` |        |
| Line: all match      | Pass if **every** line matches a regex                    | All lines match `status: (ok\ | idle)` |
| Line count threshold | Pass if the number of lines satisfies a comparison        | Fewer than 5 lines total      |        |

A single endpoint can have **multiple check conditions** — all must pass for the
endpoint to be considered healthy. Conditions can mix freely: an endpoint can have
a status code check, a scalar field check, and an array check all active at once.

---

### 11.7 Endpoint Health Monitoring — Setup UI

**Adding an endpoint monitor:**

```
Monitoring → Endpoint Checks → [+ Add endpoint]

  ── Basic ────────────────────────────────────────────────────────────
  Name           [Payment Gateway Status                            ]
                  Used in alerts: "Payment Gateway Status is unhealthy"

  URL            [https://api.techpartners.com/health                ]
  Method         [GET ▾]

  ── Authentication ───────────────────────────────────────────────────
  Auth type      [Bearer token ▾]
  Token          [••••••••••••••••••••••••••••••••••]  [Reveal]

                 + Add another header

  ── Poll settings ────────────────────────────────────────────────────
  Check every    [5 min ▾]   (options: 1 min / 5 min / 15 min / 30 min / 1 hr)
  Timeout        [10 s ▾]

  ── Partner mapping ──────────────────────────────────────────────────
  Partner        [TechPartners Ltd ▾]   (or: [Internal ops only])
  Alert whom     [✓] Ops channel (#ops-alerts)
                 [✓] Partner's channels (TechPartners Slack, TechPartners Telegram)

  ── Alert behaviour ──────────────────────────────────────────────────
  Alert cooldown    [4 hours ▾]   (re-alert after this long if still unhealthy)
  Recovery alert    [✓] Send recovery notification when healthy again

  [Test now →]   [Save]
```

**"Test now" fires one poll immediately, shows the raw result:**

The test panel shows the HTTP status, response time, detected format, raw body
(truncated at 4KB with a "Show full response" toggle), and the result of every
existing check condition. Format is detected from the `Content-Type` response
header and shown explicitly so the operator knows which check types will be
available.

_Example — JSON endpoint:_

```
Test result — Payment Gateway Status
──────────────────────────────────────────────────────────
HTTP 200  ·  284ms  ·  Format detected: JSON (application/json)
Response:
  {
    "status": "ok",
    "data": {
      "error_rate": 0.02,
      "transaction_id": "txn_a8f3c1",
      "region": "us-east"
    }
  }

Checks:
  ✓  HTTP status in range (200–299): 200  PASS
  ✓  JSON field threshold: data.error_rate = 0.02 < 0.05  PASS
  ✓  Response time: 284ms < 2000ms  PASS

Overall: HEALTHY
──────────────────────────────────────────────────────────
```

_Example — XML endpoint:_

```
Test result — Inventory Feed Health
──────────────────────────────────────────────────────────
HTTP 200  ·  511ms  ·  Format detected: XML (application/xml)
Response:
  <?xml version="1.0"?>
  <health>
    <status>degraded</status>
    <queue_depth>847</queue_depth>
    <node id="node-42" region="eu-west"/>
  </health>

Checks:
  ✗  XPath value equals: //status/text() = "degraded"  ≠  "ok"  FAIL
  ✓  HTTP status in range (200–299): 200  PASS

Overall: UNHEALTHY
──────────────────────────────────────────────────────────
```

_Example — Plain text endpoint:_

```
Test result — Service Status Feed
──────────────────────────────────────────────────────────
HTTP 200  ·  92ms  ·  Format detected: plain text (text/plain)
Response:
  status: ok
  errors: 0
  uptime: 99.97%

Checks:
  ✓  Regex match: ^status: ok  PASS
  ✓  Response time: 92ms < 500ms  PASS

Overall: HEALTHY
──────────────────────────────────────────────────────────
```

If the `Content-Type` is absent or wrong, an override dropdown appears:
`[Override format: JSON ▾ / XML / Plain text]`. If a check fails or the request
errors, the test result shows which check failed and why — operators debug auth
and field paths here before saving.

**Adding health check conditions (step 2, after basic config is saved):**

The check type dropdown is scoped to the detected format. For a JSON endpoint:

```
Payment Gateway Status → Checks → [+ Add check]

  Format: JSON  (detected from Content-Type)   [Override ▾]

  Check type     [JSON field threshold ▾]
                  ─────────────────────────────
                  Always available:
                    HTTP status in range
                    Response body contains
                    Response time
                  ─────────────────────────────
                  JSON:
                  ● JSON field equals
                  ● JSON field threshold
                  ● JSON field exists

  JSON path      [data.error_rate                    ]
                  Dot-notation.  e.g. data.status, result[0].count
                  ┌ Detected fields (from last test) ────────────┐
                  │  data.error_rate      (number)                │
                  │  data.transaction_id  (string)                │
                  │  data.region          (string)                │
                  │  status               (string)                │
                  └───────────────────────────────────────────────┘

  Condition      [≥ ▾]  [0.05]

  Unhealthy message (shown in alert):
  [Error rate: {value} (threshold: 5%)                  ]

  [Save check]
```

For an XML endpoint, the same panel shows XPath options instead:

```
  Format: XML  (detected from Content-Type)   [Override ▾]

  Check type     [XPath value threshold ▾]

  XPath          [//queue_depth/text()               ]
                  XPath 1.0 expression.
                  ┌ Detected nodes (from last test) ──────────────┐
                  │  //status/text()        "degraded"  (string)   │
                  │  //queue_depth/text()   847         (number)    │
                  │  //node/@id             "node-42"   (string)    │
                  │  //node/@region         "eu-west"   (string)    │
                  └───────────────────────────────────────────────-┘

  Condition      [< ▾]  [500]

  Unhealthy message:
  [Queue depth: {value} (threshold: 500)             ]

  [Save check]
```

For a plain text endpoint:

```
  Format: plain text  (detected from Content-Type)   [Override ▾]

  Check type     [Regex match ▾]
                  ──────────────────────────────
                  Always available:
                    HTTP status in range
                    Response body contains
                    Response time
                  ──────────────────────────────
                  Plain text:
                  ● Regex match      (pass if body matches pattern)
                  ● Exact match      (pass if full body equals string)

  Pattern        [^status: ok                        ]
                  Regular expression (JavaScript syntax)
                  [Test pattern against last response →]

  Unhealthy message:
  [Service status is not "ok"                        ]

  [Save check]
```

"Test pattern against last response" evaluates the regex immediately in the browser
against the cached test response body, highlighting the match or showing no-match.
Operators debug regex patterns without triggering another live poll.

Auto-detect (field list for JSON, node list for XML) reads the last test response
and surfaces available paths by type — operators never need to write paths from
memory.

**Handling complex responses — arrays, nested objects, mixed structures:**

When the test response contains arrays, the test panel calls them out explicitly
before the operator builds any checks:

```
Test result — Order Processing API
──────────────────────────────────────────────────────────
HTTP 200  ·  198ms  ·  Format: JSON

Response:
  {
    "updated_at": "2026-11-12T14:22:00Z",
    "services": [
      {"id": "payments",     "error_count": 2,  "status": "ok",       "region": "us-east"},
      {"id": "fulfilment",   "error_count": 47, "status": "degraded", "region": "eu-west"},
      {"id": "notifications","error_count": 0,  "status": "ok",       "region": "ap-south"}
    ],
    "failed_jobs": []
  }

Arrays detected:
  services      3 items   fields: id (string), error_count (number), status (string), region (string)
  failed_jobs   0 items   (empty — cannot inspect fields until items exist)

Scalar fields:
  updated_at  (string)   "2026-11-12T14:22:00Z"

[+ Add check on services →]   [+ Add check on failed_jobs →]   [+ Add scalar check →]
──────────────────────────────────────────────────────────
```

Clicking "Add check on services" opens the array check builder — no code,
no JSONPath, just a visual form:

```
Add check — services array
──────────────────────────────────────────────────────────
Array:         services  (3 items)

Evaluate:      [any item ▾]
               ─────────────────────────────────────
               ● any item       (alert if one or more items match)
               ● all items      (alert if any item does NOT match)
               ● none           (alert if any item matches at all)
               ● count where…   (alert based on how many items match)
               ● specific item  (check one item by index)
               ─────────────────────────────────────

Where:         [error_count ▾]   [≥ ▾]   [10]
               ─ fields detected in services ─
               ● id           (string)
               ● error_count  (number)
               ● status       (string)
               ● region       (string)

Unhealthy message:
  [{count} service(s) have error_count ≥ 10             ]
  (supports: {count} = number of matching items, {value} = field value)

Preview (evaluated against last test response):
  ┌──────────────────────────────────────────────────────┐
  │  id "fulfilment"   —  error_count = 47  ✗ FAILS      │
  │  id "payments"     —  error_count = 2   ✓ passes     │
  │  id "notifications"—  error_count = 0   ✓ passes     │
  │                                                       │
  │  Result: 1 item matches — check would FAIL           │
  │  (any item ≥ 10 → UNHEALTHY)                         │
  └──────────────────────────────────────────────────────┘

[Save check]
──────────────────────────────────────────────────────────
```

The preview evaluates the condition against the cached test response immediately
— the operator sees exactly which items trigger the alert before saving anything.

**"Count where" mode** — alert based on how many items match:

```
Evaluate:      [count where ▾]

Where:         [error_count]  [≥ ▾]  [10]

Count:         [> ▾]  [1]
               (alert if more than 1 item matches the where condition)

Preview:
  1 item matches  →  1 > 1 is FALSE  →  check would PASS
  (change threshold to ≥ 1 to catch the current case)
```

**"Specific item" mode** — check one item at a known index:

```
Evaluate:      [specific item ▾]

Index:         [0]
               (0 = first item; negative index: -1 = last item)

Where:         [status]  [equals ▾]  [ok]

Preview:
  services[0]  →  id: "payments", status: "ok"  →  "ok" == "ok"  PASS
```

**Nested arrays** — arrays within arrays, or arrays inside nested objects:

```
Response:
  {
    "warehouses": [
      {
        "name": "us-east",
        "lines": [
          {"id": "line-1", "active": true},
          {"id": "line-2", "active": false}
        ]
      },
      {
        "name": "eu-west",
        "lines": [
          {"id": "line-3", "active": true}
        ]
      }
    ]
  }

Arrays detected:
  warehouses          2 items   fields: name (string), lines (array)
  warehouses[].lines  3 items   fields: id (string), active (boolean)
                                (flattened across all parent items)
```

Nested arrays are flattened for check purposes — "any item in
`warehouses[].lines` where `active == false`" evaluates across all lines in all
warehouses as a single collection. Operators do not need to know which warehouse
contained the inactive line; they just need to know one exists. The alert message
and preview show which specific items triggered the condition.

**Arrays of primitives** — arrays containing strings or numbers directly (not objects):

```
Response:
  {
    "failed_job_ids": [1042, 1107, 1203],
    "active_regions": ["us-east", "eu-west"]
  }

Arrays detected:
  failed_job_ids  3 items   (number)
  active_regions  2 items   (string)

Check on failed_job_ids:
  Evaluate:  [any item ▾]
  Value:     [> ▾]  [1100]
  (each item value is compared directly — no field name needed)

  Preview:  1107 > 1100 ✗  →  check FAILS
```

**Root-level array** — when the entire response body is an array:

```
Response:
  [
    {"service": "payments",      "status": "ok"},
    {"service": "fulfilment",    "status": "degraded"},
    {"service": "notifications", "status": "ok"}
  ]

Array detected:
  (root)   3 items   fields: service (string), status (string)

[+ Add check on (root) →]
```

Root arrays are treated identically to named arrays — all check modes apply.

**Combining scalar and array checks on the same endpoint:**

A single monitor can have any combination of check types active simultaneously.
All must pass for the endpoint to be healthy:

```
Order Processing API — active checks:
  1.  HTTP status in range (200–299)                          [scalar]
  2.  services: any item where error_count ≥ 10 → FAIL        [array]
  3.  failed_jobs: length > 0 → FAIL                          [array length]
  4.  Response time < 2000ms                                  [scalar]
```

If check 2 fails (one service has error_count = 47) the endpoint is UNHEALTHY
and an alert fires — even if checks 1, 3, and 4 pass. The alert message includes
the specific failing check and the values that caused it.

**Endpoint monitor list view:**

```
Monitoring → Endpoint Checks

  Name                         Partner              Status     Last checked
  ──────────────────────────────────────────────────────────────────────────
  ● Payment Gateway Status     TechPartners Ltd     Healthy    2 min ago
  ● Order Processing API       FastCo               Healthy    5 min ago
  ● Internal CRM Health        (ops only)           Healthy    1 min ago
  🔴 Inventory Feed            GlobalCo             UNHEALTHY  3 min ago    [View →]
  ⏸ Fulfilment API Backup      TechPartners Ltd     Paused     —

  [+ Add endpoint]
```

Clicking a row opens the monitor detail: current status, last response, check
conditions, alert history, and a 24-hour status timeline.

---

### 11.8 Endpoint Health Monitoring — Alert Behaviour

**When a check fails — what fires:**

The scheduler marks the endpoint `unhealthy` after the first failed poll (no
consecutive-failure threshold by default — add one in the check config if needed
to reduce noise from transient blips).

**Ops channel alert (e.g., Slack #ops-alerts):**

```
🔴 ENDPOINT ALERT — Payment Gateway Status
──────────────────────────────────────────────────────────
Partner:   TechPartners Ltd
Status:    UNHEALTHY  ·  first detected 12 Nov 14:23

Failed checks:
• JSON field threshold: data.error_rate = 0.23  (threshold: < 0.05)

Last response: HTTP 200  ·  312ms
  data.error_rate:      0.23
  data.transaction_id:  "txn_x7k2m"
  data.region:          "us-east"

[↩ Reply to partner]   [⏸ Pause monitoring]   [📋 View history]
──────────────────────────────────────────────────────────
```

**Partner channel alert (what the mapped partner receives, if enabled):**

```
[Acme Corp] Automated alert — 12 Nov 14:23

⚠ Our monitoring has detected an issue with Payment Gateway Status:
Error rate: 23% (threshold: 5%)

Please check your integration and contact us if you need assistance.

[Acknowledge →]
```

The partner alert text is **operator-customisable per monitor**. The default uses
the unhealthy message from the check config; operators can write a plain-language
message that makes sense to the partner without exposing internal field paths.

**Recovery notification:**

Once all checks pass again:

```
🟢 RECOVERED — Payment Gateway Status
──────────────────────────────────────────────────────────
Partner:   TechPartners Ltd
Recovered: 12 Nov 15:04

All checks passed.
  data.error_rate:  0.01

Downtime duration: 41 minutes
──────────────────────────────────────────────────────────
```

The same goes to the partner channel if recovery notifications are enabled.

**Alert cooldown:**

If the endpoint stays unhealthy, the ops and partner channels are not spammed.
After the initial alert, the next alert fires only after the configured cooldown
period (default: 4 hours), unless the endpoint has recovered and degraded again
(a new degradation event always fires regardless of cooldown).

**Flap protection:**

If an endpoint alternates healthy/unhealthy more than 3 times within 10 minutes,
the scheduler pauses alerting for 30 minutes and posts a single "endpoint is
flapping — alerts paused" notice. This prevents a misbehaving API from generating
a wall of ops noise. The monitor is still polled and results still recorded.

---

### 11.9 Endpoint Health Monitoring — Database Schema & API Routes

**Schema:**

```sql
-- One row per configured endpoint monitor
CREATE TABLE endpoint_monitors (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                UUID NOT NULL REFERENCES orgs(id),
  name                  TEXT NOT NULL,
  url                   TEXT NOT NULL,
  method                TEXT NOT NULL DEFAULT 'GET',    -- 'GET' | 'POST'
  request_headers       JSONB NOT NULL DEFAULT '{}',    -- {header: value}
  request_params        JSONB NOT NULL DEFAULT '{}',    -- {param: value} (appended to URL)
  request_body          TEXT,                           -- POST body (raw string)
  poll_interval_seconds INTEGER NOT NULL DEFAULT 300,
  timeout_seconds       INTEGER NOT NULL DEFAULT 10,
  detected_content_type TEXT,  -- set on first successful test poll; drives check type UI
  format_override       TEXT,  -- 'json' | 'xml' | 'text' | null (null = use detected)
  partner_id            UUID REFERENCES partners(id),   -- null = ops-only
  alert_ops_channel     BOOLEAN NOT NULL DEFAULT TRUE,
  alert_partner_channel BOOLEAN NOT NULL DEFAULT FALSE,
  partner_alert_text    TEXT,      -- operator-authored message to partner; null = auto
  cooldown_hours        INTEGER NOT NULL DEFAULT 4,
  recovery_alert        BOOLEAN NOT NULL DEFAULT TRUE,
  status                TEXT NOT NULL DEFAULT 'active', -- 'active' | 'paused' | 'deleted'
  last_polled_at        TIMESTAMPTZ,
  last_health_status    TEXT,       -- 'healthy' | 'unhealthy' | 'error' | null
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by            UUID NOT NULL REFERENCES users(id)
);

-- One row per check condition on an endpoint monitor
CREATE TABLE endpoint_monitor_checks (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id        UUID NOT NULL REFERENCES endpoint_monitors(id) ON DELETE CASCADE,
  check_type        TEXT NOT NULL,
  -- ── Format-agnostic (always available) ──────────────────────────────────
  --   'status_code_in_range'    — HTTP status between min and max
  --   'body_contains'           — literal string present anywhere in body
  --   'response_time_ms'        — round-trip time comparison
  --
  -- ── JSON scalar ──────────────────────────────────────────────────────────
  --   'json_field_equals'       — dot-notation path, exact value match
  --   'json_field_threshold'    — dot-notation path, numeric comparison
  --   'json_field_exists'       — dot-notation path, presence check
  --
  -- ── JSON array ───────────────────────────────────────────────────────────
  --   'json_array_any'          — fail if any item matches sub-condition
  --   'json_array_all'          — fail if any item does NOT match sub-condition
  --   'json_array_none'         — fail if any item matches sub-condition
  --   'json_array_count'        — fail if count of matching items satisfies comparison
  --   'json_array_length'       — fail if total array length satisfies comparison
  --   'json_array_item'         — check single item at index, then scalar sub-condition
  --   (nested arrays: array_path uses dot-notation with [] to flatten, e.g. "regions[].nodes")
  --
  -- ── XML ──────────────────────────────────────────────────────────────────
  --   'xpath_value_equals'      — XPath 1.0 expression, exact value match
  --   'xpath_value_threshold'   — XPath 1.0 expression, numeric comparison
  --   'xpath_node_exists'       — XPath 1.0 expression, presence check
  --   'xpath_count_threshold'   — count() of XPath result set, numeric comparison
  --
  -- ── Plain text / HTML ────────────────────────────────────────────────────
  --   'regex_match'             — JS-compatible regex against full body
  --   'exact_match'             — full-body exact string comparison
  --   'line_any_matches'        — any line in body matches regex
  --   'line_all_match'          — every line in body matches regex
  --   'line_count_threshold'    — number of lines satisfies comparison
  config            JSONB NOT NULL,
  -- status_code_in_range:    {"min": 200, "max": 299}
  -- body_contains:           {"text": "healthy"}
  -- response_time_ms:        {"max": 2000}
  --
  -- json_field_equals:       {"path": "data.status", "value": "ok"}
  -- json_field_threshold:    {"path": "data.error_rate", "op": ">=", "value": 0.05}
  -- json_field_exists:       {"path": "data.transaction_id"}
  --
  -- json_array_any:          {"array_path": "services", "field": "error_count", "op": ">=", "value": 10}
  -- json_array_all:          {"array_path": "services", "field": "status", "op": "==", "value": "ok"}
  -- json_array_none:         {"array_path": "jobs", "field": "severity", "op": "==", "value": "critical"}
  -- json_array_count:        {"array_path": "services", "field": "error_count", "op": ">=", "value": 10,
  --                           "count_op": ">", "count_value": 1}
  -- json_array_length:       {"array_path": "failed_jobs", "op": ">", "value": 0}
  -- json_array_item:         {"array_path": "services", "index": 0, "field": "status", "op": "==", "value": "ok"}
  -- (primitive array — field omitted, value compared directly to item):
  -- json_array_any:          {"array_path": "failed_job_ids", "op": ">", "value": 1000}
  -- (nested / flattened array):
  -- json_array_any:          {"array_path": "warehouses[].lines", "field": "active", "op": "==", "value": false}
  -- (root-level array — array_path is empty string ""):
  -- json_array_any:          {"array_path": "", "field": "status", "op": "==", "value": "degraded"}
  --
  -- xpath_value_equals:      {"xpath": "//status/text()", "value": "ok"}
  -- xpath_value_threshold:   {"xpath": "//queue_depth/text()", "op": "<", "value": 500}
  -- xpath_node_exists:       {"xpath": "//job[@id]"}
  -- xpath_count_threshold:   {"xpath": "//service[error_count >= 10]", "op": "==", "value": 0}
  --
  -- regex_match:             {"pattern": "^status: ok", "flags": "i"}
  -- exact_match:             {"value": "healthy"}
  -- line_any_matches:        {"pattern": "^ERROR:", "flags": ""}
  -- line_all_match:          {"pattern": "status: (ok|idle)"}
  -- line_count_threshold:    {"op": "<", "value": 10}
  unhealthy_message TEXT,
  -- shown in alert when this check fails
  -- supports interpolation: {count} = matching item count, {value} = field value,
  --   {index} = item index, {total} = total array length
  sort_order        INTEGER NOT NULL DEFAULT 0
);

-- One row per poll execution
CREATE TABLE endpoint_monitor_results (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id           UUID NOT NULL REFERENCES endpoint_monitors(id),
  org_id               UUID NOT NULL REFERENCES orgs(id),
  polled_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  status_code          INTEGER,
  response_content_type TEXT,         -- raw Content-Type header from response
  response_body        TEXT,          -- truncated at 8KB
  response_time_ms     INTEGER,
  health_status        TEXT NOT NULL, -- 'healthy' | 'unhealthy' | 'error'
  failed_check_ids     UUID[],        -- which checks failed
  error_message        TEXT           -- connection error / timeout / TLS error / etc.
);
CREATE INDEX ON endpoint_monitor_results (monitor_id, polled_at DESC);

-- One row per alert event (status transition: healthy→unhealthy or back)
CREATE TABLE endpoint_monitor_alerts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id        UUID NOT NULL REFERENCES endpoint_monitors(id),
  org_id            UUID NOT NULL REFERENCES orgs(id),
  alert_type        TEXT NOT NULL,  -- 'degraded' | 'recovered' | 'flapping'
  alerted_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  recovered_at      TIMESTAMPTZ,    -- set when recovery fires (degraded rows only)
  delivery_log      JSONB            -- per-destination delivery status
);
```

**API routes:**

```
GET    /endpoint-monitors                           list monitors (filter: partner_id, status)
POST   /endpoint-monitors                           create monitor
GET    /endpoint-monitors/:id                       get monitor with checks + latest result
PATCH  /endpoint-monitors/:id                       update config (name, url, auth, intervals, etc.)
DELETE /endpoint-monitors/:id                       soft-delete (status → 'deleted')

POST   /endpoint-monitors/:id/checks                add a check condition
PATCH  /endpoint-monitors/:id/checks/:checkId       update a check
DELETE /endpoint-monitors/:id/checks/:checkId       remove a check

POST   /endpoint-monitors/:id/test                  fire one poll immediately (no alert, returns result)
PATCH  /endpoint-monitors/:id/pause                 set status → 'paused'
PATCH  /endpoint-monitors/:id/resume                set status → 'active'

GET    /endpoint-monitors/:id/results               poll history (paginated, newest first)
GET    /endpoint-monitors/:id/alerts                alert event history

-- Routing rules (§11.10)
GET    /endpoint-monitors/:id/rules                         list routing rules
POST   /endpoint-monitors/:id/rules                         create rule
PATCH  /endpoint-monitors/:id/rules/:ruleId                 update rule
DELETE /endpoint-monitors/:id/rules/:ruleId                 delete rule
PATCH  /endpoint-monitors/:id/rules/reorder                 reorder (drag order persisted)
POST   /endpoint-monitors/:id/rules/:ruleId/conditions      add condition to rule
PATCH  /endpoint-monitors/:id/rules/:ruleId/conditions/:cId update condition
DELETE /endpoint-monitors/:id/rules/:ruleId/conditions/:cId remove condition
POST   /endpoint-monitors/:id/rules/:ruleId/destinations    add destination to rule
DELETE /endpoint-monitors/:id/rules/:ruleId/destinations/:dId remove destination
GET    /endpoint-monitors/:id/partner-mappings              list partner field mappings
POST   /endpoint-monitors/:id/partner-mappings              create mapping
PATCH  /endpoint-monitors/:id/partner-mappings/:mId         update mapping
DELETE /endpoint-monitors/:id/partner-mappings/:mId         delete mapping
```

**Scheduler integration:**

Each tick, the scheduler selects all `status = 'active'` monitors where
`last_polled_at IS NULL OR last_polled_at < now() - poll_interval_seconds`.
For each, it:

1. Makes the HTTP request with the configured method, headers, params, and body.
2. Evaluates all routing rules top to bottom (§11.10). For each rule whose
   conditions match, fires alerts to that rule's configured destinations. If the
   rule has `stop_on_match = true`, evaluation stops after it fires.
3. If no routing rules are configured, falls back to evaluating the simple check
   conditions and alerting the monitor's default destinations.
4. Writes a result row to `endpoint_monitor_results`, recording which rules fired.
5. Updates `last_polled_at` and `last_health_status` on the monitor row.

Alert dispatch reuses the existing channel sender infrastructure — the same
`sendSlack`, `sendTelegram`, `sendDiscord` functions used for announcements and
reminders, so all partner channel types are supported without additional code.

---

### 11.10 Endpoint Health Monitoring — Conditional Routing Rules

The simple check system (§11.6) answers one question: is this endpoint healthy
or not? Routing rules answer a richer question: **what exactly is wrong, how bad
is it, and who specifically needs to know right now?**

A rule is an if/then block: IF the response meets a set of conditions, THEN send
a specific message to a specific set of channels. Rules are evaluated in order
on every poll. Multiple rules can fire on the same poll. An operator can also
mark a rule "stop after this" so that if a critical rule fires, the lower-severity
warning rule is skipped.

This is built visually — no code, no query language, no configuration files.
A non-technical operator can read every rule out loud in plain English and
immediately understand what it does.

---

**Step 1 — Choose a starting template (shown when first opening Rules):**

Rather than a blank canvas, the operator picks a pattern:

```
Order Processing API → Rules → [+ Add rules]

  Start from a template:

  ┌─────────────────────────────────────────────────────────┐
  │  🔴 Severity tiers                                       │
  │  Route critical and warning conditions to different      │
  │  channels based on how bad the problem is                │
  └─────────────────────────────────────────────────────────┘
  ┌─────────────────────────────────────────────────────────┐
  │  👥 Route by partner                                     │
  │  Loop through results and alert each partner's own       │
  │  channel based on which items belong to them             │
  └─────────────────────────────────────────────────────────┘
  ┌─────────────────────────────────────────────────────────┐
  │  📈 Threshold escalation                                 │
  │  Different destinations as a metric crosses thresholds   │
  └─────────────────────────────────────────────────────────┘
  ┌─────────────────────────────────────────────────────────┐
  │  ✏ Start from scratch                                    │
  └─────────────────────────────────────────────────────────┘
```

Templates pre-fill the rule structure. The operator fills in the field names,
thresholds, and destinations — the if/then skeleton is already there.

---

**Template: Severity tiers**

The most common pattern. Different severity levels route to different people.
After picking the template, the operator sees:

```
Order Processing API — Rules

  ┌── Rule 1 ─────────────────────────────────────── 🔴 CRITICAL ──┐
  │                                                                   │
  │  IF   [services ▾]  [any item ▾]  [error_count ▾]  [≥ ▾]  [50] │
  │  AND  [data.status ▾]  [equals ▾]  [error]                       │
  │       [+ Add condition]                                           │
  │                                                                   │
  │  THEN alert:  [#executive-alerts ▾]  [+ Add channel]             │
  │               [CEO mobile — SMS ▾]                                │
  │                                                                   │
  │  Message:   [CRITICAL: {count} service(s) down — error rate {value}]
  │  Cooldown:  [1 hour ▾]                                           │
  │  [✓] Stop checking other rules if this one fires                 │
  │                                                                   │
  └────────────────────────────────────────────────── ↕ drag ────────┘

  ┌── Rule 2 ──────────────────────────────────────── ⚠ WARNING ──┐
  │                                                                  │
  │  IF   [services ▾]  [any item ▾]  [error_count ▾]  [≥ ▾]  [10]│
  │       [+ Add condition]                                          │
  │                                                                  │
  │  THEN alert:  [#ops-alerts ▾]  [+ Add channel]                  │
  │               [TechPartners Telegram ▾]                          │
  │                                                                  │
  │  Message:   [WARNING: {count} service(s) above error threshold]  │
  │  Cooldown:  [4 hours ▾]                                         │
  │  [ ] Stop checking other rules if this one fires                 │
  │                                                                  │
  └───────────────────────────────────────────────── ↕ drag ────────┘

  ┌── Rule 3 ──────────────────────────────────────── ℹ INFO ──────┐
  │                                                                  │
  │  IF   [services ▾]  [any item ▾]  [error_count ▾]  [> ▾]  [0] │
  │                                                                  │
  │  THEN alert:  [#ops-alerts ▾]                                   │
  │                                                                  │
  │  Message:   [FYI: {count} service(s) have non-zero errors]       │
  │  Cooldown:  [24 hours ▾]                                        │
  │  [ ] Stop checking other rules if this one fires                 │
  │                                                                  │
  └───────────────────────────────────────────────── ↕ drag ────────┘

  [+ Add rule]
```

Each rule is a self-contained card. Drag to reorder. "Stop checking other rules
if this one fires" is a plain-English checkbox — no jargon. Multiple conditions
within a rule are AND logic (all must be true). Multiple rules run independently
unless stop-on-match is set.

**Live preview — which rules would fire on the last poll:**

```
  [Preview against last response →]

  ┌──────────────────────────────────────────────────────────────────┐
  │  Last poll: 12 Nov 14:22  ·  HTTP 200  ·  198ms                  │
  │                                                                   │
  │  Rule 1 🔴 CRITICAL   — conditions: ✗ NOT MET (error_count max  │
  │                          = 47, threshold 50 not reached)         │
  │                          → would NOT fire                         │
  │                                                                   │
  │  Rule 2 ⚠ WARNING    — conditions: ✓ MET                        │
  │                          services.fulfilment: error_count = 47    │
  │                          → would fire → #ops-alerts, TechPartners │
  │                          message: "WARNING: 1 service(s) above    │
  │                           error threshold"                        │
  │                                                                   │
  │  Rule 3 ℹ INFO        — conditions: ✓ MET (rule 2 did not stop) │
  │                          services.payments: error_count = 2       │
  │                          services.fulfilment: error_count = 47    │
  │                          → would fire → #ops-alerts               │
  │                          message: "FYI: 2 service(s) have         │
  │                           non-zero errors"                        │
  └──────────────────────────────────────────────────────────────────┘

  Rules look right?  [Save rules →]  or  [Keep editing]
```

The preview is evaluated in the browser against the cached test response — no
live poll triggered. The operator sees exactly which rules fire and what message
would be sent before committing.

---

**Template: Route by partner — per-item routing**

This is the looping case. The operator wants to iterate over an array and route
each failing item to the specific partner it belongs to, rather than sending a
single generic alert.

**Step 1 — Map array items to partners:**

Before building rules, the operator tells the system how to identify which partner
each array item belongs to:

```
Order Processing API → Partner field mappings → [+ Add mapping]

  This mapping tells the system which partner each item in an array belongs to,
  so alerts can be routed to that partner's channels automatically.

  Array:          [services ▾]
  Identify by:    [id ▾]       (the field whose value names the partner)

  Map values to partners:
  ┌────────────────────────────────────────────────────────────────┐
  │  "payments"      →  [TechPartners Ltd ▾]                       │
  │  "fulfilment"    →  [FastCo ▾]                                 │
  │  "notifications" →  [GlobalCo ▾]                              │
  │                     [+ Add row]                                 │
  │                                                                 │
  │  Values detected from last test response:                       │
  │    "payments", "fulfilment", "notifications"  (auto-filled ✓)  │
  └────────────────────────────────────────────────────────────────┘

  [ ] Alert unmapped items to ops channel as a fallback

  [Save mapping]
```

The detected values are auto-filled from the last test response — the operator
just selects the partner from a dropdown for each one.

**Step 2 — Build the routing rule using the mapping:**

```
  ┌── Rule 1 ──────────────────────────────────── Route by partner ──┐
  │                                                                    │
  │  Loop through:  [services ▾]                                      │
  │                                                                    │
  │  For each item where:                                              │
  │    [error_count ▾]  [≥ ▾]  [10]                                   │
  │    [+ Add condition]                                               │
  │                                                                    │
  │  Route to:  [Matched partner's channels ▾]                        │
  │             (uses partner field mapping — services.id)             │
  │  Also:      [✓] Alert #ops-alerts as well                         │
  │                                                                    │
  │  Message to partner:                                               │
  │    [Your {id} service has elevated errors: {error_count}]         │
  │                                                                    │
  │  Message to ops:                                                   │
  │    [{partner_name}: {id} service error_count = {error_count}]     │
  │                                                                    │
  │  Cooldown:  [4 hours ▾]   (per partner — each partner's cooldown  │
  │                             is tracked independently)             │
  │                                                                    │
  └────────────────────────────────────────────────────────────────────┘
```

**Preview for partner routing:**

```
  [Preview against last response →]

  ┌──────────────────────────────────────────────────────────────────┐
  │  Evaluating rule: Loop through services where error_count ≥ 10   │
  │                                                                   │
  │  services.payments     — error_count = 2   ✓ does NOT match      │
  │  services.fulfilment   — error_count = 47  ✗ MATCHES             │
  │    → partner: FastCo                                              │
  │    → would alert: FastCo Slack, FastCo Telegram                  │
  │    → partner message: "Your fulfilment service has elevated       │
  │       errors: 47"                                                 │
  │    → ops message: "FastCo: fulfilment service error_count = 47"  │
  │  services.notifications — error_count = 0  ✓ does NOT match      │
  │                                                                   │
  │  Result: 1 item matched, 1 partner alerted                        │
  └──────────────────────────────────────────────────────────────────┘
```

The partner sees a message specific to their service. The ops team sees a message
naming the partner and the service. Neither receives noise about services they
are not responsible for.

**Cooldown is tracked per partner** — if FastCo's fulfilment service is still
degraded on the next poll, FastCo's channel is not alerted again until FastCo's
cooldown window expires. TechPartners' cooldown is independent — if their payments
service degrades later, they are alerted immediately regardless of FastCo's state.

---

**Template: Threshold escalation**

For metrics that get progressively worse, different thresholds route to escalating
destinations. Pre-filled structure:

```
  ┌── Rule 1 ──────────────────────────────────────────────────────┐
  │  IF   [data.error_rate ▾]  [≥ ▾]  [0.25]                       │
  │  THEN alert [#executive-alerts]  [CEO mobile — SMS]             │
  │  Message: [Error rate critical: {value}% — immediate action req] │
  │  [✓] Stop checking other rules if this one fires               │
  └────────────────────────────────────────────────────────────────┘

  ┌── Rule 2 ──────────────────────────────────────────────────────┐
  │  IF   [data.error_rate ▾]  [≥ ▾]  [0.10]                       │
  │  THEN alert [#ops-alerts]  [TechPartners Telegram]              │
  │  Message: [Error rate elevated: {value}%]                        │
  │  [✓] Stop checking other rules if this one fires               │
  └────────────────────────────────────────────────────────────────┘

  ┌── Rule 3 ──────────────────────────────────────────────────────┐
  │  IF   [data.error_rate ▾]  [≥ ▾]  [0.05]                       │
  │  THEN alert [#ops-alerts]                                       │
  │  Message: [Error rate slightly above normal: {value}%]           │
  │  [ ] Stop checking other rules if this one fires               │
  └────────────────────────────────────────────────────────────────┘
```

With stop-on-match enabled on rules 1 and 2, a 30% error rate only fires rule 1
— the team gets one precise "critical" alert, not three overlapping alerts at
different severity levels.

---

**Routing rule destination: Ticket creation**

In addition to alerting channels, a routing rule can automatically create a
Linear or Jira ticket when it fires. This is useful for degradations that need
a tracked resolution — not just a channel notification.

```
  ┌── Rule 1 ──────────────────────────────────────────────────────┐
  │  IF   [data.error_rate ▾]  [≥ ▾]  [0.25]                       │
  │  THEN alert [#executive-alerts]                                 │
  │       + create ticket in [Linear ▾]  [Platform Ops ▾]          │
  │                                                                 │
  │  Ticket title:   [Alert: {monitor_name} — error rate {value}%] │
  │  Assign to:      [Auto-assign (round-robin) ▾]                 │
  │  [✓] Stop checking other rules if this one fires               │
  └────────────────────────────────────────────────────────────────┘
```

When the rule fires:
1. The alert message is sent to any configured channel destinations
2. A ticket is created in Linear or Jira simultaneously
3. The ticket body includes the monitor name, check that failed, field value,
   endpoint URL, and timestamp
4. The ticket ID is shown in the alert message sent to channels:
   `"Alert created → Linear: PLT-482"` — so the team can find the issue immediately
5. When the endpoint recovers, a recovery comment is added to the open ticket
   (it is not auto-closed — the team owns resolution)

If the same rule fires again before the previous ticket is resolved, a comment is
added to the existing open ticket rather than creating a duplicate. The ticket is
found by looking for an open issue with a matching `channelops_monitor_id` label.

---

**Combining routing rules with simple checks:**

Routing rules and simple checks coexist on the same monitor. Simple checks
determine the overall `healthy/unhealthy` status used in the recovery notification
and the status timeline. Routing rules determine who gets what message and when.
An operator can have both active — for example, use simple checks to define
"healthy" for the status page, and routing rules to drive nuanced alerting.

---

**§11.9 schema additions for routing rules:**

```sql
-- One routing rule per monitor (the if/then block)
CREATE TABLE endpoint_monitor_rules (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id       UUID NOT NULL REFERENCES endpoint_monitors(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,           -- "Critical", "Warning", "Route by partner"
  rule_type        TEXT NOT NULL DEFAULT 'standard',
  -- 'standard'       — evaluate conditions, alert destinations
  -- 'loop_by_partner'— iterate array, route each item to its mapped partner
  array_path       TEXT,    -- set for loop_by_partner: which array to iterate
  sort_order       INTEGER NOT NULL DEFAULT 0,
  stop_on_match    BOOLEAN NOT NULL DEFAULT FALSE,
  ops_also         BOOLEAN NOT NULL DEFAULT FALSE,  -- for loop_by_partner: also alert ops
  message_template TEXT,    -- supports {value}, {count}, {item.field}, {partner_name}
  ops_message_template TEXT, -- separate template for ops copy on loop_by_partner rules
  cooldown_hours   INTEGER NOT NULL DEFAULT 4,
  status           TEXT NOT NULL DEFAULT 'active',  -- 'active' | 'paused'
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Conditions within a rule (AND logic — all must be true for rule to fire)
CREATE TABLE endpoint_monitor_rule_conditions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id     UUID NOT NULL REFERENCES endpoint_monitor_rules(id) ON DELETE CASCADE,
  check_type  TEXT NOT NULL,   -- same enum as endpoint_monitor_checks.check_type
  config      JSONB NOT NULL,  -- same config structure
  sort_order  INTEGER NOT NULL DEFAULT 0
);

-- Destinations a rule alerts when it fires
CREATE TABLE endpoint_monitor_rule_destinations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id          UUID NOT NULL REFERENCES endpoint_monitor_rules(id) ON DELETE CASCADE,
  destination_type TEXT NOT NULL,
  -- 'channel'        — a specific connected channel (target_id)
  -- 'partner'        — all channels belonging to a partner (partner_id)
  -- 'matched_partner'— partner resolved via field mapping (loop_by_partner rules only)
  -- 'ticket'         — auto-create a Linear / Jira issue
  target_id        UUID REFERENCES targets(id),
  partner_id       UUID REFERENCES partners(id),
  ticket_config    JSONB
  -- for destination_type='ticket':
  -- { "provider": "linear"|"jira",
  --   "project_id": "...",
  --   "team_id": "...",         -- Linear
  --   "assignee_id": "...",     -- optional
  --   "title_template": "Alert: {monitor_name} — {check_name}",
  --   "body_template": "## Alert\n\n{message}\n\n**Endpoint:** {endpoint_url}\n**Time:** {fired_at}" }
);

-- Maps array item field values to partner entities (for loop_by_partner rules)
CREATE TABLE endpoint_monitor_partner_mappings (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id   UUID NOT NULL REFERENCES endpoint_monitors(id) ON DELETE CASCADE,
  array_path   TEXT NOT NULL,    -- e.g. "services"
  id_field     TEXT NOT NULL,    -- e.g. "id" — field identifying the partner
  field_value  TEXT NOT NULL,    -- e.g. "fulfilment"
  partner_id   UUID NOT NULL REFERENCES partners(id),
  UNIQUE (monitor_id, array_path, id_field, field_value)
);

-- Per-rule, per-partner cooldown tracking (so each partner's cooldown is independent)
CREATE TABLE endpoint_monitor_rule_cooldowns (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id    UUID NOT NULL REFERENCES endpoint_monitor_rules(id) ON DELETE CASCADE,
  partner_id UUID REFERENCES partners(id),  -- null for non-partner rules
  target_id  UUID REFERENCES targets(id),   -- null for partner rules
  last_fired_at TIMESTAMPTZ NOT NULL,
  UNIQUE (rule_id, partner_id, target_id)
);
```

---

**Friction audit rows for routing rules:**

| #   | Friction point                                               | Root cause                                             | Mitigation                                                   |
| --- | ------------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------ |
| 154 | Operator builds rules in the wrong order — warning rule above critical rule, so warning always fires first and critical is never reached | Rule evaluation order is top-to-bottom and not obvious | Rules are numbered (1, 2, 3…); order is shown visually with drag handles; "stop on match" checkbox label reads "Stop here — don't check rules below this one if this fires" |
| 155 | "Stop checking other rules" checkbox is unintuitive — operator doesn't realise it means lower-severity rules won't fire | Behaviour is non-obvious from label alone              | Preview panel makes it explicit: it shows which rules would and would not fire, and greyed-out rules that were blocked by a stop-on-match explicitly say "skipped — rule 1 stopped evaluation" |
| 156 | Partner field mapping requires exact string match — a value in the array that isn't mapped fires to nobody | Unmapped items silently drop                           | "Alert unmapped items to ops channel as a fallback" checkbox on the mapping config, defaulting to ON; unmapped items shown in preview with "no partner mapped — would go to ops fallback" |
| 157 | Per-partner cooldown is invisible — operator doesn't know that FastCo's cooldown is independent from TechPartners' | Cooldown UI only shows one global timer                | Monitor detail view shows a cooldown status row per partner: "FastCo: next alert available in 2h 14m  ·  TechPartners: ready" |
| 158 | Operator adds multiple conditions to a rule expecting OR logic, but it's AND — rule never fires | AND vs OR ambiguity                                    | Conditions within a rule are joined by an explicit "AND" label between them; an "OR" option is available as a toggle between any two conditions; the plain-English rule summary below the builder always reads out the logic ("if any service error_count ≥ 50 AND status equals error") |

---

### 11.11 Endpoint Health Monitoring — Maintenance Windows

During planned maintenance, an operator knows an endpoint will be unavailable or
degraded. Without maintenance windows, every alert that fires during that window
is noise — and worse, the partner may receive an alert for an outage that the
operator already knew about and deliberately planned.

**Creating a maintenance window:**

```
Monitoring → Endpoint Checks → Payment Gateway Status → [+ Maintenance window]

  ── Window details ───────────────────────────────────────────────
  Name          [Scheduled DB maintenance — 18 Nov              ]
  Start         [Sat 18 Nov 2025  02:00]  [UTC ▾]
  End           [Sat 18 Nov 2025  04:00]  [UTC ▾]

  ── Scope ────────────────────────────────────────────────────────
  Apply to:  ● This endpoint only
             ○ All endpoints for partner: TechPartners Ltd
             ○ All endpoints in this org

  ── Behaviour ────────────────────────────────────────────────────
  During window:
  [✓] Suppress all alerts (endpoint still polled, results recorded)
  [✓] Send a "maintenance in progress" notice to ops channel at window start
  [ ] Send a "maintenance in progress" notice to partner channels at window start

  After window ends:
  [✓] Send recovery notice if endpoint is healthy when window closes
  [ ] Resume normal alerting immediately if still degraded at window end
      (otherwise: wait for next alert cooldown to expire first)

  [Save window]
```

Polling continues during a maintenance window — results are recorded but alerts
are not sent. This means the recovery detection still works: if the endpoint is
healthy when the window closes, the recovery notice fires immediately.

**One-off vs recurring windows:**

```
  Recurrence:
  ● One-off  (the window above)
  ○ Weekly   — e.g. "Every Sunday 02:00–04:00 UTC"
  ○ Monthly  — e.g. "First Sunday of each month 02:00–04:00 UTC"
  ○ Custom CRON  [0 2 * * 0                              ]
                  (Advanced — for irregular maintenance schedules)
```

Recurring windows are common for endpoints with regular maintenance cycles (weekly
database maintenance, monthly infrastructure updates). Creating a recurring window
once prevents repeated "alert was noise, it was just maintenance" situations.

**Active window indicator:**

During a maintenance window, the monitor's status card in the dashboard shows:

```
Payment Gateway Status    🔧 Maintenance window active
                          Ends in 1h 23m  ·  Alerts suppressed
```

Ops alerts already in the channel are not modified — a message that fired before
the window opened stays visible. Only alerts that would fire during the window
are held.

**Forced-end a window early:**

If maintenance finishes ahead of schedule, the operator can close the window early:

```
Payment Gateway Status → [Maintenance window active] → [End early →]
```

Ending early resumes normal alerting immediately. If the endpoint is healthy at
that moment, a recovery notice fires.

**DB schema:**

```sql
CREATE TABLE endpoint_monitor_maintenance_windows (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  monitor_id  UUID REFERENCES endpoint_monitors(id) ON DELETE CASCADE,
                -- NULL if org_id scope (all-org window)
  org_id      UUID NOT NULL REFERENCES orgs(id),
  partner_id  UUID REFERENCES partners(id),
                -- NULL = this-endpoint-only or all-org; set = all endpoints for partner
  name        TEXT NOT NULL,
  starts_at   TIMESTAMPTZ NOT NULL,
  ends_at     TIMESTAMPTZ NOT NULL,
  rrule       TEXT,          -- iCal RRULE string for recurring windows (NULL = one-off)
  suppress_alerts  BOOLEAN NOT NULL DEFAULT TRUE,
  notify_ops_start BOOLEAN NOT NULL DEFAULT TRUE,
  notify_partner_start BOOLEAN NOT NULL DEFAULT FALSE,
  notify_recovery  BOOLEAN NOT NULL DEFAULT TRUE,
  status      TEXT NOT NULL DEFAULT 'scheduled',
  -- 'scheduled' | 'active' | 'completed' | 'cancelled'
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

**Friction audit rows for maintenance windows:**

| #   | Friction point                                               | Root cause                                              | Mitigation                                                   |
| --- | ------------------------------------------------------------ | ------------------------------------------------------- | ------------------------------------------------------------ |
| 159 | Operator forgets to create a window — alert fires during planned maintenance, partner panics | No reminder to create a window before known maintenance | When a scheduled announcement is created with "maintenance" in the title or content, a prompt: "This looks like a maintenance notice. Create a monitoring window to suppress alerts during this period? [Yes →]" |
| 160 | Recurring window runs at the wrong UTC time after DST change | DST transitions shift local time but UTC doesn't move   | Windows specified in UTC are not affected by DST. Windows specified in a local timezone auto-adjust: a window set for "02:00 London time" fires at 01:00 UTC in winter and 01:00 UTC in summer (both are 02:00 London). The effective UTC time is shown at creation to avoid surprises |
| 161 | Window ends but endpoint is still degraded — operator unsure whether to alert or wait | Post-window alerting behaviour is ambiguous             | "Resume alerting immediately if still degraded at window end" checkbox is explicit; default is ON with a plain-language note: "If the endpoint is still unhealthy when maintenance ends, an alert will fire as if it just failed." |

---

## 12. Reminder Recipient UX — Clarity for the Other Side

### 12.1 Telegram / WhatsApp / Line / Viber

```
[Acme Corp] Action required by Friday 14 Nov:

Please confirm you have completed the v3.2 SDK upgrade.

The designated contact for your organization should confirm.
One confirmation covers your team.

[Done ✓]
```

After tap: button replaced with `✓ Confirmed by @username · [date time]`

**WhatsApp sessions and reminders:**
If the reminder fires more than 24 hours after the recipient's last reply, a
pre-approved template is used. The template includes the same call-to-action
button. Session management is transparent to the operator.

### 12.2 Slack / Mattermost / Discord

```
[Acme Corp] Action required by Friday 14 Nov

👉 React ✅ to confirm — one reaction from your team is enough.
```

### 12.3 Teams / Google Chat

Adaptive Card / Card v2 with native "Done ✓" button. Click updates the card
in-place — visible to the whole channel.

### 12.4 Email

```
[Done ✓ →]   ← one-click, no login, signed token in URL
```

### 12.5 SMS

```
[Acme Corp] Action req by Fri 14 Nov. Reply YES to confirm.
Full details: channelops.io/r/abc123
```

### 12.6 Branding

**Today:** sender is shared bot/number/email. Message always prefixed
with `[Org Name]`. Display name is customizable by every customer (§5.0.3).

**Branded bot, number and sender domain (not built yet; planned for every customer):** Recipients recognise the
sender — acceptance and response rates significantly higher.

---

## 13. API Design

REST. `/api/v1/`. Auth: Bearer JWT.

```
-- Auth & orgs
POST   /auth/signup
POST   /auth/login
PATCH  /orgs/:id

-- Spaces & team (§16)
GET    /spaces                                list all Spaces the caller can access
POST   /spaces                                create Space (Org Admin)
PATCH  /spaces/:id                            rename / update description
POST   /spaces/:id/archive                    archive Space (Org Admin)
GET    /spaces/:id/members                    list members + roles
POST   /spaces/:id/members                    add existing org member to Space
PATCH  /spaces/:id/members/:user_id           change role
DELETE /spaces/:id/members/:user_id           remove from Space
GET    /spaces/:id/channels                   list channels assigned to this Space
POST   /spaces/:id/channels/assign            assign channel(s) to Space
POST   /spaces/:id/channels/share             share channel from another Space
DELETE /spaces/:id/channels/:channel_id       unassign channel
POST   /spaces/cross-space-send               Org Admin only — send across all Spaces

-- Team members & invites (org-level)
GET    /team                                  list all org members
POST   /invites                               invite new member (email + Space assignments)
GET    /invites/:token                        public — used by invite accept page
POST   /invites/:token/confirm                accept invite (creates account or links existing)
DELETE /invites/:id                           revoke pending invite
PATCH  /team/:user_id/role                    change org role (Owner only)
DELETE /team/:user_id                         deactivate member (revokes all Space access)

-- Platform connections
POST   /workspaces/slack/oauth/start
GET    /workspaces/slack/oauth/callback
POST   /workspaces/slack/request-install

POST   /workspaces/teams/oauth/start
GET    /workspaces/teams/oauth/callback
POST   /workspaces/teams/request-install

POST   /workspaces/gchat/oauth/start
GET    /workspaces/gchat/oauth/callback

POST   /workspaces/telegram/link/start
POST   /workspaces/telegram/link/confirm
POST   /workspaces/telegram/provision-bot        create branded bot (not built yet)

POST   /workspaces/whatsapp/connect              provision via Twilio BSP
POST   /workspaces/whatsapp/verify-otp
GET    /workspaces/whatsapp/status               poll Meta + 10DLC approval
GET    /workspaces/whatsapp/templates            list approved templates
POST   /workspaces/whatsapp/virtual-number       provision Twilio virtual number

POST   /workspaces/line/link/start
POST   /workspaces/line/link/confirm

POST   /workspaces/viber/link/start
POST   /workspaces/viber/link/confirm

POST   /workspaces/discord/oauth/start
GET    /workspaces/discord/oauth/callback

POST   /workspaces/mattermost/connect            token + server URL
POST   /workspaces/rocketchat/connect

POST   /workspaces/email/lists
POST   /workspaces/email/lists/:id/recipients
GET    /workspaces/email/domain-status           SPF/DKIM/DMARC check
POST   /workspaces/email/domain-verify           trigger DNS recheck

POST   /workspaces/sms/lists
POST   /workspaces/sms/lists/:id/recipients
POST   /workspaces/sms/virtual-number
GET    /workspaces/sms/registration-status       10DLC status

GET    /workspaces

-- Partners
GET    /partners
POST   /partners
PATCH  /partners/:id
DELETE /partners/:id

-- Suppression
GET    /suppression
POST   /suppression
DELETE /suppression/:id

-- Invite Admin flow
POST   /invites
GET    /invites/:token                           public
POST   /invites/:token/confirm

-- Channel health
GET    /targets/:id/health
POST   /targets/:id/health/check

-- Labels
GET    /labels
POST   /labels
DELETE /labels/:id

-- Targets
GET    /targets
PATCH  /targets/:id
DELETE /targets/:id
POST   /targets/:id/auto-tag

-- Health monitoring
POST   /targets/:id/monitor
GET    /targets/:id/monitor
POST   /targets/:id/monitor/detect
DELETE /targets/:id/monitor

-- Announcements
POST   /announcements
GET    /announcements
GET    /announcements/:id
POST   /announcements/:id/preview
POST   /announcements/:id/test
POST   /announcements/:id/send
POST   /announcements/:id/schedule
POST   /announcements/:id/submit-approval        Operator submits for approval
POST   /announcements/:id/approve               Admin approves
POST   /announcements/:id/reject                Admin rejects
POST   /announcements/:id/cancel                Stop a scheduled message: it is not sent, credits are released, the queued send is removed
POST   /announcements/:id/unschedule            Edit a scheduled message: back to a draft, send time kept, credits released, queued send removed
DELETE /announcements/:id
GET    /announcement-templates
POST   /announcements/unfurl

-- Monitoring conversations (bidirectional triage)
GET    /conversations                        list open conversations (filters: partner, platform, status, assignee)
GET    /conversations/:id                    full conversation: messages + replies + internal notes
POST   /conversations/:id/reply             send reply to partner channel
PATCH  /conversations/:id/resolve           mark resolved (optional closing message to partner)
PATCH  /conversations/:id/assign            assign to a team member
POST   /conversations/:id/reclassify        override AI classification
POST   /conversations/:id/internal-note     add internal note (not sent to partner)
GET    /monitor/alerts                       legacy: same as /conversations (open only)

-- Routing rules
GET    /routing-rules
POST   /routing-rules
PATCH  /routing-rules/:id
DELETE /routing-rules/:id
POST   /routing-rules/apply-defaults

-- Reminders
POST   /reminders
GET    /reminders/:id/progress

-- Audit log
GET    /audit-log

-- Notifications
GET    /notification-preferences
PATCH  /notification-preferences

-- Inbound webhooks (no auth — signature-validated)
POST   /webhooks/slack
POST   /webhooks/teams
POST   /webhooks/gchat
POST   /webhooks/telegram
POST   /webhooks/whatsapp            Twilio inbound
POST   /webhooks/line
POST   /webhooks/viber
POST   /webhooks/discord
POST   /webhooks/mattermost          outgoing webhook from self-hosted server
POST   /webhooks/rocketchat
POST   /webhooks/email               inbound reply parsing
POST   /webhooks/sms                 Twilio inbound (STOP, YES, keyword replies)
POST   /webhooks/linear
POST   /webhooks/pagerduty
POST   /webhooks/resolve

-- AI Agent triggers (§43.3)
GET    /agent/triggers                        list trigger rules for caller's Spaces
POST   /agent/triggers                        create trigger rule
PATCH  /agent/triggers/:id                    update rule (prompt, filter, approver)
DELETE /agent/triggers/:id                    delete trigger rule
POST   /agent/triggers/:id/test               fire trigger manually with test payload
GET    /agent/events                          list recent trigger fire events + outcomes

-- Conversational interface (§43.4) — internal only, not public API
POST   /ai/chat                               process natural language query; returns streamed response + actions taken

-- MCP Server — exposed at separate endpoint: mcp.channelops.io/v1
-- The MCP server is a separate process that validates API key auth
-- and calls the internal REST API above. Not part of the customer-facing API.
-- Tools available via MCP: list_spaces, list_channels, create_announcement,
--   submit_for_approval, send_announcement, get_delivery_status,
--   check_ack_progress, add_channel, list_announcements

-- API Keys (MCP auth)
GET    /api-keys                              list keys (hashed — key never shown again after creation)
POST   /api-keys                              create key (returns plaintext key once)
PATCH  /api-keys/:id                          rename key
DELETE /api-keys/:id                          revoke key
```

---

## 14. Billing

### 14.1 Pricing — One Plan, Paid Per Seat

ChannelOps has one plan. Every customer gets every feature and pays for the number of
seats (people with a login). The price is one global amount in US dollars per seat per
month, with an annual option that gives some months free. Nothing here is a fixed number
in code or in this document: **staff set the price per seat, the annual discount, the
payment grace days, the monthly credit allowance per seat for each credit type, the credits
one send costs, the credit packs, the low-balance alert levels, per-workspace allowance
overrides and gifts in the admin app ("Price and credits")**. Only a super admin can
change them, each change needs a reason, and each change is written to the audit log with
the old and the new value (ADR 0020).

- **Trial:** 14 days (`trial_duration_days`), every feature, no card.
- **Credits:** email, SMS, WhatsApp, Line, Viber and AI. Each seat has a wallet with an
  allowance that resets monthly and expires, and a top-up that never expires. The org has
  a reserve that admins buy into and move credits out of. Slack, Teams, Telegram and
  Discord sends use no credits.
- **Billing:** ChannelOps owns the seat and renewal logic. A payment provider only takes
  payments, through one `PaymentProvider` interface, and the active provider is an admin
  setting (ADR 0021). The first adapter is Flutterwave. Prices are in USD.
- **Failed payment:** a 14-day grace period (setting), then the org is read-only.
- **One plan:** every feature is included; there is no Enterprise tier and no custom pricing (ADR 0029). SSO, SCIM and a custom domain are open to every customer.

The public pricing page reads the price, the annual discount and the allowances from
`GET /api/pricing`. The earlier four-tier table (Starter, Pro, Growth, Scale) is retired.


### 14.2 Cancellation & Data Policy

**Cancel anytime.** Self-serve from Settings → Billing → Cancel plan.
No "call sales to cancel" wall. No long-term lock-in unless you're on an annual plan.

- **Monthly plans:** Cancel anytime. Access continues to end of billing period. No refund for partial months.
- **Annual plans:** Cancel anytime. Refunded pro-rata for unused full months.
- **Trial expiry:** Account switches to read-only mode (browse, export, view logs — cannot send). All channels stay connected. Upgrade restores full access instantly. Data deleted 30 days after trial expiry with email warning.
- **Post-cancellation:** Data retained for 30 days. Owner receives "Your data will be deleted in 30 days — export now" email on cancellation.

**Scheduled sends and active reminders at cancellation:**

When a customer cancels their plan, any announcements scheduled after the plan
end date and any active reminders are surfaced explicitly before cancellation
is confirmed:

```
Before you cancel:

  You have 2 scheduled announcements after your plan end date (30 Nov):
    • "Q4 Partner Update"         scheduled 5 Dec
    • "Maintenance Window Alert"  scheduled 12 Dec

  You have 1 active reminder:
    • "Product update v4.2 confirmation"  (running until 20 Dec)

  These will NOT be sent after your plan ends.
  [View and reschedule →]   [Cancel plan anyway →]
```

The "View and reschedule" link opens the affected items in a sidebar so the
operator can either reschedule within the remaining plan period or export the
content before confirming cancellation. This prevents silent loss of scheduled
work the operator may have forgotten about.

**Plan downgrade:** there is no channel limit, so a change of seat count never forces the customer to remove channels. A change takes effect at the next billing cycle.

The operator is shown a list of their channels sorted by last-active date, making
it easy to archive the least-used ones first. Channels removed from ChannelOps are
not deleted from the platforms (the bot stays in the group) — they can be re-added
later if the customer upgrades.

**Data export (every customer):**
```
Settings → Export data

Exports a .zip file containing:
  • All announcements and delivery logs (CSV)
  • All contact lists — email, phone (CSV)
  • Audit log (CSV)
  • Reminder history and acknowledgments (CSV)

Download is ready within 5 minutes for most accounts.
[Request export →]
```

**Account deletion:**
```
Settings → Danger Zone → Delete organisation

This permanently deletes:
  • All announcements, logs, and contacts
  • All channel connections (bots are removed from groups)
  • All team members and billing data

Confirm by typing your organisation name: [              ]
[Delete organisation →]
```

Deletion is immediate. Bots are removed from all connected channels within 1 hour.
A final "your account has been deleted" email is sent to the Owner.

### 14.3 AI Provider Model

Classification and formatting run on our Anthropic API key — baked into pricing.
Bring-your-own-key (BYOK) is built and available to every customer (Settings → BYOK).

### 14.4 Implementation

- Billing is owned by ChannelOps (seats, renewals, credits, grace period). A payment provider only takes the payment,
  through the `PaymentProvider` interface (ADR 0021). The first adapter is Flutterwave.
- Annual billing is the same plan with the discount months set by staff. An invoice-based option is not built yet.
- Settings → Billing shows the plan, the seats, the next renewal, the payment method and the invoices
  (`GET /api/subscription`, `GET /api/subscription/invoices`).
- Settings → Credits shows each credit wallet for the signed-in person and the org reserve (`GET /api/credits`).
  Low-balance alerts fire at the levels staff set.

---

## 15. Tech Stack

**Three separate applications sharing one database:**

```
1. Customer product    app.channelops.io        Next.js — what customers use
2. Internal admin panel  admin.channelops.io    Next.js — ChannelOps team only
3. Background scheduler  (internal service)     Node.js — announcements, reminders, monitoring, AI agent triggers
```

All three read/write the same Postgres database. The admin panel and scheduler
never expose endpoints to the public internet — only the customer product does.
The admin panel is on separate infrastructure so a customer product outage cannot
take it down.

| Layer                    | Single-tenant (current) | SaaS                                                         |
| ------------------------ | ----------------------- | ------------------------------------------------------------ |
| DB                       | SQLite                  | Postgres + PgBouncer (isolation in the application, ADR 0024) |
| Plan limits              | Hardcoded constants     | One seat plan; price, allowances and credit rates are settings staff edit in the admin app |
| Secrets                  | `.env`                  | AWS Secrets Manager                                          |
| Scheduler                | Single process          | BullMQ + Redis, per-platform rate limiting                   |
| Auth                     | Cookie session          | Better Auth (self-hosted, open-source) — sessions, MFA (TOTP), SSO (SAML/OIDC), API keys, org membership |
| Slack                    | Manual token            | OAuth + progressive scopes + admin request flow              |
| Teams                    | —                       | Bot Framework + Azure OAuth + pending-approval state         |
| Google Chat              | —                       | Chat API OAuth + pending-approval state                      |
| Telegram                 | Manual token            | Deep link + managed bot provisioning                         |
| WhatsApp                 | —                       | Twilio BSP + Meta verification + template management         |
| Line                     | —                       | Line Messaging API + verified account + deep link            |
| Viber                    | —                       | Viber Business API + deep link                               |
| Discord                  | Manual webhook          | OAuth + full bot install (Gateway intents for ack and monitoring; webhook-only for send-only mode) |
| Mattermost               | —                       | Token + server URL + version check + outgoing webhook for monitoring |
| Rocket.Chat              | —                       | Token + server URL + outgoing webhook                        |
| Email                    | —                       | SendGrid/SES + SPF/DKIM wizard + bounce management + unsubscribe |
| SMS                      | —                       | Twilio + 10DLC registration + keyword-reply ack              |
| Channels                 | `targets.toml`          | DB-backed + partner entity + auto-tagger + health monitor    |
| Spaces                   | None                    | Isolated operational contexts within an org; per-Space roles, channels, approval chains, analytics |
| Seats                    | None                    | Billed per seat; enforced via DB, not code constants |
| Plan limits              | Hardcoded               | Seats and credits are the only limits; both are settings staff edit in the admin app, no deploy |
| Branding                 | None                    | Display name + logo for every customer; full branded infra not built yet |
| Approval flow            | None                    | Operator → Admin → Send (optional per Space)                 |
| Acknowledgment           | None                    | Per-announcement ack config + partner-level tracking + auto follow-up scheduler |
| Bidirectional triage     | None                    | Reply from ops channel → sent to partner source channel in original thread; full conversation in ops card |
| Suppression              | None                    | Cross-platform suppression list                              |
| Demo mode                | None                    | WYSIWYG + localStorage persistence                           |
| Notifications            | None                    | Email + Slack opt-in for all send outcomes                   |
| AI (composition)         | None                    | Optional "Improve ✦" per platform (formatting itself is by fixed rules) + "Check my message" tone checks + smart schedule suggestions; every customer |
| AI (conversational)      | None                    | Natural language queries + send commands; every customer     |
| AI (Developer API)       | None                    | ChannelOps as MCP tool source; every customer; rate-limited |
| AI (Auto-pilot triggers) | None                    | PagerDuty / incident.io / Datadog / Grafana / GitHub / webhook → auto-draft; every customer |
| Audit log                | None                    | Customer audit log (Space-scoped, 2yr) + internal admin audit log (permanent) |
| Admin panel              | None                    | Internal ops console: plan config, per-org overrides, feature flags, trial management, impersonation, cross-org analytics |
| Mobile                   | None                    | Phase 2                                                      |

---

## 15.1 Database Migrations — Strategy & Conventions

### Up / Down Migrations

Every schema change is expressed as a versioned migration file with both
an `UP` section (apply) and a `DOWN` section (rollback). No migration is
shipped without a working `DOWN`.

```
migrations/
  0001_initial_schema.sql
  0002_add_spaces.sql
  0003_add_announcements_ack.sql
  0004_add_platform_connections.sql
  0005_rename_targets_to_channels.sql
  ...
  NNNN_<description>.sql     ← always 4-digit zero-padded
```

Each file follows this structure:

```sql
-- migrations/0005_rename_targets_to_channels.sql

-- UP
ALTER TABLE targets RENAME TO channels;
ALTER TABLE targets_health RENAME TO channel_health;
ALTER TABLE partner_monitors RENAME COLUMN target_id TO channel_id;

-- DOWN
ALTER TABLE channels RENAME TO targets;
ALTER TABLE channel_health RENAME TO targets_health;
ALTER TABLE partner_monitors RENAME COLUMN channel_id TO target_id;
```

### Migration Rules

| Rule                                                         | Reason                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------ |
| Never edit an existing migration                             | Other environments may have already applied it               |
| Every migration has a working `DOWN`                         | Rollback must be possible without data loss                  |
| Never drop a column in the same migration that removes the code using it | Deploy app first (ignores column), then drop in next migration |
| Additive changes first, removals later                       | Backwards-compatible deploys                                 |
| `NOT NULL` columns always have a `DEFAULT` or a backfill in the same migration | Prevents failures on existing rows                           |
| `UNIQUE` and index additions are `CONCURRENTLY` in production | Avoids table locks                                           |
| Foreign key constraints added after data backfill            | Prevents FK violations during backfill                       |

### Migration Runner

Migrations run automatically on application startup before the first request
is served. The runner:
1. Reads the `schema_migrations` table to find applied migrations
2. Applies pending ones in ascending order
3. Wraps each migration in a transaction (DDL is transactional in Postgres)
4. Rolls back the transaction and alerts on any failure — does not partially apply

Manual rollback: `node migrate down` applies the `DOWN` section of the most
recently applied migration. `node migrate down --steps 3` rolls back the last 3.

### Schema Migration Log Table

```sql
CREATE TABLE schema_migrations (
  version     TEXT PRIMARY KEY,  -- '0005_rename_targets_to_channels'
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  applied_by  TEXT NOT NULL      -- service name or 'manual'
);
```

---

## 15.2 Framework & Library Decisions

These choices are locked. Do not revisit without a concrete reason — switching
any of these mid-build is months of rework.

### Repo Structure — Self-contained Apps

ChannelOps is three independent apps under a single `apps/` folder. Each app
has its own `package.json`, `tsconfig.json`, `node_modules`, and `.env.example`.
There is no shared package layer — the database schema, types, and utilities
are inlined into `src/db/` and `src/types/` within each app that needs them.

```
channelops/
└── apps/
    ├── web/          # Next.js 15 — customer UI + admin panel
    │   └── src/
    ├── api/          # Hono — REST API + webhook ingestion
    │   ├── migrations/   # SQL migration files
    │   └── src/
    │       ├── db/       # Drizzle schema, client, migrate runner, secrets
    │       └── types/    # Shared TS types (Platform, DeliveryStatus, …)
    └── worker/       # Node.js — BullMQ jobs, scheduler, ack polling
        └── src/
            ├── db/       # Same db code, inlined
            └── types/    # Same types, inlined
```

Each app is started independently:

```bash
cd apps/web    && npm install && npm run dev   # :3000
cd apps/api    && npm install && npm run dev   # :3001
cd apps/worker && npm install && npm run dev
```

---

### Applications

| Service              | Technology              | Rationale                                                              |
| -------------------- | ----------------------- | ---------------------------------------------------------------------- |
| Customer web UI      | Next.js 15 (App Router) | RSC, file-based routing, excellent AI code generation support          |
| Internal admin panel | Next.js 15 (App Router) | Same patterns as web — same mental model, separate deployment          |
| REST API + webhooks  | Hono + Zod (Node.js)    | Lightweight, TypeScript-first, ultrafast. `@hono/zod-openapi` generates OpenAPI docs from Zod schemas automatically. Hono RPC gives the Next.js frontend a fully type-safe API client with no manual fetch wrappers. |
| Background worker    | Node.js + BullMQ        | Scheduled sends, reminders, ack polling, AI classification — long-running, not HTTP |

**Why Hono + Zod:**
The structure that scales to a team is `routes → services → repositories` — a
three-layer separation that any engineer understands in minutes. This structure
is enforced by convention in Hono, not by a framework. NestJS enforces the same
pattern through decorators and DI containers; Hono enforces it through folder
structure and code review. The practical result is identical. Hono wins because:

- **`@hono/zod-openapi`** — define a route with a Zod schema, get OpenAPI docs
  automatically. Same benefit as NestJS decorators, zero magic, one less mental
  model for new hires to learn.
- **Zod schemas are both validation and TypeScript types.** One definition per
  request/response shape. No DTO classes, no class-transformer, no decorators.
- **Hono RPC** — generates a fully type-safe client for the Next.js frontend.
  API calls become typed function calls. Types flow from DB schema → API →
  frontend with no manual duplication.
- **Readable at a glance.** A new engineer reads a Hono route and understands
  it immediately. NestJS requires understanding decorators, DI, module wiring.
- **Runtime flexibility.** Runs on Node.js today. Bun or Cloudflare Workers
  later if performance demands it — no code change needed.

**Layer conventions (enforced from day one):**

```
apps/api/src/
├── routes/
│   ├── announcements.ts   # Hono route definitions + Zod schemas + OpenAPI spec
│   ├── spaces.ts
│   ├── partners.ts
│   ├── channels.ts
│   ├── reminders.ts
│   └── webhooks.ts
├── services/
│   ├── announcements.service.ts   # Business logic — no HTTP concepts
│   ├── spaces.service.ts
│   └── ...
├── repositories/
│   ├── announcements.repo.ts      # Drizzle queries — no business logic
│   ├── spaces.repo.ts
│   └── ...
├── middleware/
│   ├── auth.ts            # Better Auth session guard
│   ├── rate-limit.ts      # Per API-key rate limiting
│   └── logger.ts
└── index.ts
```

Routes handle HTTP only — validate input, call a service, return a response.
Services contain all business logic — no `Request` or `Response` objects.
Repositories contain all DB queries — no business logic, no HTTP.
This separation is non-negotiable. Enforce it from the first commit.

**Why a separate API service (not Next.js API routes):**
Next.js API routes are serverless-style — no persistent connections, no
long-running processes. The API needs persistent WebSocket support (real-time
delivery status), fine-grained rate limiting per API key, and clean separation
from the UI deployment. A dedicated Hono service handles all of this
without the constraints of the Next.js runtime.

---

### Core Libraries

| Layer            | Library                  | Notes                                                                   |
| ---------------- | ------------------------ | ----------------------------------------------------------------------- |
| Auth             | Better Auth              | Self-hosted, open-source (MIT). Sessions, MFA (TOTP + backup codes), SSO (SAML/OIDC), org membership, invite flows. Runs on our infrastructure — no third party holds user credentials. |
| ORM              | Drizzle ORM              | TypeScript-first, SQL-close, fast. No magic — queries are readable      |
| Job queue        | BullMQ + Redis           | Scheduled announcements, reminder fire-and-retry, ack polling, AI jobs. Dead-letter queues and per-platform rate limiting built in |
| Payments         | `PaymentProvider` interface (Flutterwave first) | ChannelOps owns seats, renewals and credits; the provider only takes payments (ADR 0021) |
| Email            | `EmailProvider` interface (Resend and Amazon SES) | Invite emails, approval notifications, scheduled PDF reports; a provider only sends, holds domains, reports bounces and receives replies (ADR 0036, 0039) |
| Object storage   | Cloudflare R2            | Announcement attachments, exported reports. No egress fees              |
| Platform SDK     | `@slack/web-api`         | Slack — existing, keep                                                  |
| Platform SDK     | native `fetch`           | Telegram, Discord, WhatsApp — no heavy SDK needed                       |
| Markdown parsing | marked.js                | UI preview rendering                                                    |
| AI               | `@anthropic-ai/sdk`      | Formatting, classification, Auto-pilot drafts (claude-haiku for classification, claude-sonnet for composition) |
| Structure        | Self-contained apps      | Each app has its own package.json, node_modules, and tsconfig           |
| API validation   | Zod                      | Schema-as-type: one Zod definition is both runtime validation and TypeScript type |

---

### Auth Decision Detail — Better Auth

Better Auth was chosen over managed alternatives (Clerk, Auth0) because:

| Concern               | Better Auth                         | Clerk / Auth0                        |
| --------------------- | ----------------------------------- | ------------------------------------ |
| Data ownership        | Users stored in our Postgres DB     | Users stored in their cloud          |
| Credential visibility | We never see plaintext; hashes ours | Third party holds credentials        |
| Enterprise SSO (SAML) | Built in (plugin)                   | Built in but per-user pricing        |
| MFA (TOTP)            | Built in                            | Built in                             |
| Org/member model      | Built in — maps to our org + spaces | Built in (Clerk Organizations)       |
| API key issuance      | Built in                            | Requires custom implementation       |
| Lock-in               | None — library in our codebase      | High — migration is painful          |
| Cost at scale         | Free (OSS)                          | Per-MAU pricing, expensive at scale  |

Do not revisit this decision unless Better Auth has a critical unpatched CVE
or drops TypeScript support. The lock-in cost of switching to a managed provider
is higher than any DX benefit.

---

### Infrastructure

| Resource       | Provider                 | Notes                                                              |
| -------------- | ------------------------ | ------------------------------------------------------------------ |
| Hosting        | Docker on one AWS server | Four containers: web, api, worker, admin, from GHCR images; nginx serves HTTPS |
| Database       | Postgres (Supabase)      | Pooled connections; migrations run as a separate step              |
| Cache / queue  | Redis (container)        | BullMQ queue backend + session cache                               |
| Object storage | Cloudflare R2            | Separate from the server; zero egress cost                         |
| Secrets        | Ansible vault            | Written to a private env file per service on the server            |
| CDN            | Cloudflare               | In front of app.channelops.io and api.channelops.io                |

---

## 16. Teams, Spaces & Access Control

### 16.1 Overview — The Three Layers

Access control in ChannelOps operates at three levels:

```
Organisation  (one billing account, one subscription)
└── Spaces    (isolated operational contexts — Marketing, Ops, DevRel)
    └── Roles (what each person can do within a Space)
```

**Why Spaces exist:**
Without Spaces, a Marketing Operator and a Tech Ops Operator share access to
every channel. Wrong team sends to wrong channels. Approval chains are global.
Analytics are a jumble of every team's sends.

Spaces solve this without complex per-channel ACLs. Access is scoped by where
you sit. A Marketing Operator can see and send to Marketing channels only. An
Org Admin sees everything across all Spaces.

---

### 16.2 Spaces — Isolated Operational Contexts

Each Space has its own:
- **Channels** — only channels assigned to this Space appear in its composer and send UI
- **Members** — only members added to this Space can interact with it
- **Approval chain** — a Space can require approval (via its own Space Admins) independently of other Spaces
- **Analytics view** — delivery stats, ack rates, and engagement data scoped to this Space
- **Announcement history** — operators in one Space cannot see another Space's announcements

**What is shared at org level (above Spaces):**
- Billing and subscription
- Platform connections (a Slack token is connected once at org level, then assigned to Spaces)
- Org-level Admins/Owner visibility across all Spaces
- Audit log (full cross-Space activity, Org Admin only)
- Partner registry (partner names are org-wide; channels under them are Space-scoped)

**Creating a Space:** anyone who can send (Space Operator and above, Org Admin, Org Owner)
creates one from the Spaces page, from the "Create a Space" card in the strip on the
Dashboard and the Spaces page, or from the Space menu at the top of the sidebar. The
creator becomes its Space Admin. Drafters and viewers cannot.

```
Spaces → [+ Create a Space]

  Space name:     [ Tech Operations          ]
  Description:    [ Partner update alerts and partner communications ]

  [Create space →]
```

**Joining and leaving:** a person joins a Space its admin has opened, read-only until
given a role that can send; the Org Owner may join any Space. A person may leave a
Space at any time except their last one.

After creation, the Space Admin is emailed and prompted to:
1. Assign channels to this Space (from the org's connected channels)
2. Invite team members with their Space roles

**Channel assignment:**

A channel belongs to one primary Space. It can optionally be shared (read-only
or send-enabled) to additional Spaces. Sharing is configured by the channel's
primary Space Admin or an Org Admin.

```
Settings → Spaces → Tech Operations → Channels

  Primary channels (this Space owns them):
  ● Operations TG Group
  ● #ops-alerts
  ● WhatsApp Operations Group

  Shared from other Spaces (send-enabled):
  ● #company-announcements (from: Marketing Space)  [Remove share]

  [+ Assign channels from org pool →]
```

**Space naming conventions** (shown in setup):
- Be function-specific: "Tech Operations", "Marketing & Community", "Internal IT"
- Avoid: "Team 1", "Default", or duplicating the org name

---

### 16.3 Roles — Flat Model

Six roles. No per-channel ACL complexity. Role is per-Space — a person can be
Admin in one Space and Viewer in another.

**Role definitions:**

| Role               | Scope          | What they can do                                             |
| ------------------ | -------------- | ------------------------------------------------------------ |
| **Org Owner**      | Org-wide       | Everything. Billing, org deletion, MFA enforcement, all Spaces. One per org |
| **Org Admin**      | Org-wide       | Everything except billing. Cross-Space visibility and sends. Create/archive Spaces. Cannot delete org |
| **Space Admin**    | Their Space(s) | Full control within their Space: create/send/approve announcements, manage Space members and channels, change the Space's settings, configure the approval chain |
| **Space Operator** | Their Space(s) | Everything a Space Admin can do, including approving other people's announcements, except: change Space settings (name, description, open or closed, email sender, approval rules, people's roles), remove people, archive. Can add people (never as Space Admin), answer requests to join, place channels, send directly or submit for approval by choice (unless a Space Admin turned approval on, then always submit) |
| **Space Drafter**  | Their Space(s) | Create and edit drafts, submit them for approval when approval is on. Cannot test-send, send directly, approve, change settings, remove people or archive |
| **Space Viewer**   | Their Space(s) | Read-only: delivery logs, announcement history, ops alerts (view only), ack progress, analytics. Cannot create or send anything |

**Full permission matrix:**

| Permission                        | Org Owner | Org Admin | Space Admin   | Space Operator | Space Drafter | Space Viewer |
| --------------------------------- | --------- | --------- | ------------- | -------------- | ------------- | ------------ |
| Create Spaces                     | ✓         | ✓         | —             | —              | —             | —            |
| Archive Spaces (a Space is archived, never deleted) | ✓ | ✓ | —       | —              | —             | —            |
| Invite org members                | ✓         | ✓         | —             | —              | —             | —            |
| Assign members to Spaces (never as Space Admin) | ✓ | ✓   | ✓ their Space | ✓ their Space  | —             | —            |
| Give the Space Admin role, change a person's role, remove a person | ✓ | ✓ | ✓ their Space | —       | —             | —            |
| Answer a request to join (Space Admin role only by Admins) | ✓ | ✓ | ✓ their Space | ✓ their Space | — | —       |
| Change a Space's name, description, email sender | ✓ | ✓  | ✓ their Space | —              | —             | —            |
| Join an open Space (read-only until given a role) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Join any Space, with full rights  | ✓         | —         | —             | —              | —             | —            |
| Open a Space so members can join  | ✓         | ✓         | ✓ their Space | —              | —             | —            |
| Turn approval mode on or off, set approvers | ✓ | ✓       | ✓ their Space | —              | —             | —            |
| Change branding and the email sending domain | ✓ | ✓      | —             | —              | —             | —            |
| Set the custom (white-label) domain | ✓       | —         | —             | —              | —             | —            |
| Connect new platform (org-level)  | ✓         | ✓         | —             | —              | —             | —            |
| Assign connected channel to Space (not one another team holds) | ✓ | ✓ | ✓ their Space | ✓ their Space | — | —       |
| Create announcement               | ✓         | ✓         | ✓             | ✓              | ✓             | —            |
| Edit own draft                    | ✓         | ✓         | ✓             | ✓              | ✓             | —            |
| Test send                         | ✓         | ✓         | ✓             | ✓              | —             | —            |
| Send (approval off)               | ✓         | ✓         | ✓             | ✓              | —             | —            |
| Submit for approval (Operators: by choice when approval is off, required when it is on) | ✓ | ✓ | ✓ | ✓ | ✓ | —  |
| Approve and send (when approvers are named, only they) | ✓ | ✓ | ✓ | ✓          | —             | —            |
| Cross-Space send                  | ✓         | ✓         | —             | —              | —             | —            |
| Reply to partner (ops alert)      | ✓         | ✓         | ✓             | ✓              | —             | —            |
| View delivery logs                | ✓         | ✓         | ✓             | ✓              | ✓             | ✓            |
| View ops alerts                   | ✓         | ✓         | ✓             | ✓              | ✓             | ✓            |
| Configure monitoring              | ✓         | ✓         | ✓             | —              | —             | —            |
| Manage reminders                  | ✓         | ✓         | ✓             | ✓              | —             | —            |
| View analytics                    | ✓         | ✓         | ✓             | ✓              | ✓             | ✓            |
| Manage billing                    | ✓         | —         | —             | —              | —             | —            |
| View audit log (org-wide)         | ✓         | ✓         | —             | —              | —             | —            |
| Delete org                        | ✓         | —         | —             | —              | —             | —            |

**Joining a Space.** A Space is closed by default, except the Default Space every company starts with, which is open (an admin can close it). An admin can mark any other Space *open*; any member of the organisation may then
join it themselves, and joins as a **Space Viewer** (read-only) until a Space Admin, Org Admin or Org Owner gives them a
role that can send. Anyone may leave a Space at any time. The Org Owner may join any Space, open or not, and joins as a
Space Admin. Only the Org Owner and Org Admins can create, archive or unarchive Spaces. "Space Admin" is a role a person
is given in a Space; anyone holding it in a Space has the Space Admin rights for that Space only.

**Self-approval rule:** When a Space has approval mode on, nobody approves an announcement they wrote unless they can
also change the approval rules. An Operator cannot approve their own announcement; another person who runs the Space must.
A Space Admin, an Org Admin or the Org Owner may approve their own, because they could switch approval off, and
so a one-person team is never stuck. If only one Space Admin exists, the system still prompts to add a second before
enabling approval mode. When approval mode is off, an Operator may send directly, or choose "Submit for approval".

**Approval mode per Space:**

```
Settings → Spaces → Tech Operations → Approval

  Approval mode:
  ● Off  — Space Operators can send directly, or submit for approval if they wish
  ○ On   — all sends must be approved by someone other than the author who runs the Space (Operators, Space Admins, Org Admins, Org Owner), or by the named approvers

  If on, approvers: [Alice Chen ✓]  [Bob Lee ✓]  [+ Add approver]
  Fallback (all unavailable): [Escalate to Org Admin]
```

---

### 16.4 Seats — Every Person With a Login

Billing is per seat. Every person in the org with a login who is not deactivated is one
seat, however many Spaces they are in. A pending invite is not a seat until the person
accepts. There is no seat cap and no Space cap: inviting a person, accepting an invite
and creating a Space never fail because of a limit.

- The seat count is worked out in one place (`services/seats.ts`). Billing and the team
  page read it from there.
- Removing a person takes effect at the end of the paid period. Their scheduled sends and
  reminders must first be given to someone else or cancelled (ADR 0020).
- A person who is only a viewer still counts as a seat if they have a login.

The seat count is shown on the team page and on the billing page.

### 16.5 Invite & Onboarding Flow

**Inviting a new member:**

```
Settings → Team → [+ Invite member]

  Email address:   [ sarah@acmecorp.com         ]
  Org role:        ○ Org Admin
                   ● No org-level role (add to Spaces below)

  Add to Spaces:
  ┌── Tech Operations ──────────────────────┐
  │  Role: [Space Operator ▾]                    │
  └───────────────────────────────────────────────┘
  ┌── Marketing & Community ─────────────────────┐
  │  Role: [Space Viewer ▾]                      │
  └───────────────────────────────────────────────┘
  [+ Add to another Space]

  [Send invite →]
```

Sarah receives:
```
Subject: You've been invited to join Acme Corp on ChannelOps

  Alice Chen invited you to Acme Corp's ChannelOps account.

  You'll have access to:
    • Tech Operations (Operator)
    • Marketing & Community (Viewer)

  [Accept invite →]  (expires in 7 days)
```

Accepting redirects to account creation (or sign-in if Sarah already has a
ChannelOps account — invite links to existing accounts, not duplicate account
creation).

**Pending invites:**

```
Settings → Team → Pending invites

  sarah@acmecorp.com    Tech Operations (Operator), Marketing (Viewer)
  Invited 3 days ago by Alice Chen   [Resend →]  [Revoke →]
```

**Adding someone to an additional Space later:**

Space Admins can invite existing org members to their Space directly — no need
to go through the Org Admin flow if the person already has an account:

```
Settings → Spaces → Internal IT → Members → [+ Add member]
  [Select from existing org members ▾] → George Park
  Role: [Space Operator ▾]
  [Add →]
```

---

### 16.6 SSO & Authentication

| Feature                                            | Tier                 |
| -------------------------------------------------- | -------------------- |
| Email + password                                   | All                  |
| Google Workspace SSO (OAuth)                       | All                  |
| Microsoft Entra SSO (OAuth)                        | All                  |
| SAML 2.0 (Okta, Azure AD, etc.)                    | All                  |
| SCIM provisioning (auto-create/deactivate via IdP) | All                  |
| MFA enforcement (Org-wide mandate)                 | All (Owner enforces) |

**SAML setup (every plan):**

```
Settings → Security → SAML SSO

  Give your identity provider these two things   [Copy] [Copy]
    Reply address   (where it sends people back; some call it the ACS URL)
    Identifier      (the name it knows ChannelOps by; some call it the Entity ID)

  Your provider's metadata address, or pasted metadata  → [Save configuration]
  Email domain (proved with a DNS record)

  Test the connection   [Test connection]   Last passed on 20 December 2026
  ⚠ The certificate your provider signs with expires on 10 January 2027.

  SSO only  [off until a test has passed]
```

How it behaves:
- **Certificates.** Every signing certificate in the provider's metadata is saved and trusted, so a provider that
  publishes the old and the new certificate during a rotation keeps working. Only the provider's own sign-in description
  counts; keys for other entities or for encryption are ignored. If a sign-in fails its signature check and the saved
  setup has a metadata *address*, ChannelOps reads it once (at most once a minute per company) and tries again.
- **Sign-in must start at ChannelOps** ("Sign in with SSO"). A reply is accepted only for a request ChannelOps made in
  the last 10 minutes, and only once; starting from the provider's own app tile is refused.
- **Test connection** runs a sign-in at the provider that creates no account and no session, runs every check a real
  sign-in runs (including the verified email domain) and records when it passed. Changing the provider settings or the
  email domain clears it and turns SSO only off. The Org Owner can turn on **SSO only** only after a test has passed.
- **Certificate expiry** is shown on the page from 30 days before the latest saved certificate expires.
- Signing out of ChannelOps ends the ChannelOps session only.
- The reply address and identifier are built from `BETTER_AUTH_URL`, which must be the api's public https address.

**SCIM provisioning (every plan):**

SCIM automates member lifecycle from the IdP:
- New hire in Okta → ChannelOps account created automatically
- Leaver deactivated in Okta → ChannelOps access removed within 5 minutes
- Group mapping: IdP group "Tech Ops" → Space "Tech Operations" with
  configured role

No manual invite management for large teams. Essential for 50+ seat orgs.

---

### 16.7 Cross-Space Sends (Org Admin)

When an Org Admin needs to reach every partner channel across all Spaces in one
send (company-wide incident, major version EOL, etc.):

```
Composer → Send to:

  ○ Current Space only (Tech Operations)
  ● All Spaces (Org Admin — 3 Spaces, 47 channels)

  Breakdown:
    Tech Operations   18 channels
    Marketing & Community  21 channels
    Internal IT             8 channels

  All channels must pass their Space's approval chain.
  You are Org Admin — you may self-approve for all Spaces.

  [Continue →]
```

Cross-Space sends are logged in the audit log as a cross-Space event, showing
which Org Admin initiated it and which Spaces were included.

---

### 16.8 Space Archival & Member Off-boarding

**Archiving a Space:**

```
Settings → Spaces → Internal IT → [Archive Space]

  Archiving "Internal IT":
  • All channels are unassigned (returned to org pool)
  • All members lose access to this Space
  • Announcement history is preserved (read-only, accessible to Org Admins)
  • Active reminders in this Space will be paused

  This can be reversed. [Archive →]
```

**Member departure (off-boarding):**

When an Org Admin deactivates a member:
1. They are removed from all Spaces immediately
2. Any pending announcements they submitted for approval remain (approval continues)
3. Any drafts they own are flagged: "Owner deactivated — reassign or delete"
4. If they were the only Space Admin in any Space: "⚠ Internal IT has no Space Admin
   — assign a new one before deactivating [name]"

Deactivation is immediate. Access is revoked before the confirmation screen closes.

---

### 16.9 Audit Log

Every action taken in ChannelOps is recorded. Org Admins and Owners see the
full cross-Space log. Space Admins see their Space's log only.

```
Settings → Audit Log

  Filter: [All Spaces ▾]  [All members ▾]  [All actions ▾]  [Date range ▾]

  14 Nov 09:42  alice@acmecorp.com      Sent "Product update v4.2" to 18 channels  (Tech Ops)
  14 Nov 09:31  alice@acmecorp.com      Approved "Product update v4.2"             (Tech Ops)
  14 Nov 09:28  bob@acmecorp.com        Submitted "Product update v4.2" for approval (Tech Ops)
  14 Nov 08:15  sarah@acmecorp.com      Connected #partners-emea (Slack)         (Marketing)
  13 Nov 17:02  frank@acmecorp.com      Invited george@acmecorp.com as Operator   (Org)
  13 Nov 16:44  alice@acmecorp.com      Archived "Old Space"                     (Org)

  [Export CSV →]
```

Audit log entries are immutable — they cannot be edited or deleted, even by
the Org Owner. Retained for 2 years for every customer.

---

### 16.10 DB Schema — Teams, Spaces & Access

```sql
-- Spaces (workspaces within an org)
CREATE TABLE spaces (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id),
  name            TEXT NOT NULL,
  description     TEXT,
  status          TEXT NOT NULL DEFAULT 'active',  -- 'active' | 'archived'
  approval_mode   BOOLEAN NOT NULL DEFAULT false,
  created_by      UUID NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  archived_at     TIMESTAMPTZ,
  UNIQUE (org_id, name)
);

-- Space membership (one row per user per space)
CREATE TABLE space_members (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id   UUID NOT NULL REFERENCES spaces(id),
  user_id    UUID NOT NULL REFERENCES users(id),
  role       TEXT NOT NULL,
  -- 'space_admin' | 'space_operator' | 'space_drafter' | 'space_viewer'
  added_by   UUID NOT NULL REFERENCES users(id),
  added_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (space_id, user_id)
);

-- Org-level roles (separate from space roles)
-- stored on the existing users table as org_role:
--   'org_owner' | 'org_admin' | NULL (space-only member)

-- Channel → Space assignment
-- `channels` table is defined in §10.2. One channel can belong to one primary Space
-- and optionally be shared (send_enabled or view_only) to additional Spaces.
CREATE TABLE channel_space_assignments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id   UUID NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  space_id     UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  is_primary   BOOLEAN NOT NULL DEFAULT true,
  -- false = shared (can receive sends from this Space but owned by another)
  share_mode   TEXT,  -- 'send_enabled' | 'view_only' (only when is_primary = false)
  assigned_by  UUID NOT NULL REFERENCES users(id),
  assigned_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (channel_id, space_id)
);

-- Org invites
CREATE TABLE org_invites (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       UUID NOT NULL REFERENCES orgs(id),
  email        TEXT NOT NULL,
  org_role     TEXT,  -- 'org_admin' | NULL
  invited_by   UUID NOT NULL REFERENCES users(id),
  token        TEXT NOT NULL UNIQUE,
  expires_at   TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '7 days',
  accepted_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Invite → Space role mapping (one row per space the invite grants access to)
CREATE TABLE org_invite_spaces (
  invite_id  UUID NOT NULL REFERENCES org_invites(id),
  space_id   UUID NOT NULL REFERENCES spaces(id),
  role       TEXT NOT NULL,
  PRIMARY KEY (invite_id, space_id)
);

-- Audit log
CREATE TABLE audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id),
  space_id    UUID REFERENCES spaces(id),  -- NULL for org-level actions
  actor_id    UUID NOT NULL REFERENCES users(id),
  action      TEXT NOT NULL,   -- 'announcement.sent' | 'member.invited' | 'space.archived' | etc.
  target_type TEXT,            -- 'announcement' | 'member' | 'space' | 'channel' | etc.
  target_id   TEXT,
  metadata    JSONB,           -- action-specific detail (channel count, approval notes, etc.)
  ip_address  INET,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX audit_log_org_idx   ON audit_log (org_id, created_at DESC);
CREATE INDEX audit_log_space_idx ON audit_log (space_id, created_at DESC);
CREATE INDEX audit_log_actor_idx ON audit_log (actor_id, created_at DESC);
```

---

## 17. Build Roadmap

### Phase 1 — Foundation (Slack, Telegram, Discord)
- [ ] Postgres + PgBouncer (tenant isolation in the application, ADR 0024)
- [ ] Org signup + JWT auth + MFA (TOTP) for Owner
- [ ] 14-day free trial, no credit card
- [ ] Secrets Manager
- [ ] BullMQ + Redis with per-platform rate limiting
- [ ] Platform selection wizard (reduces choice paralysis at signup)
- [ ] Demo mode: WYSIWYG composer + localStorage draft persistence
- [ ] Slack: OAuth + progressive scopes + admin request-install + search picker
- [ ] Telegram: deep link + managed bot provisioning (no BotFather)
- [ ] Discord: OAuth + full bot install (webhook-only available for send-only mode; full bot required for ack and monitoring)
- [ ] Sandbox testing (auto-created per platform, no customer setup)
- [ ] Partner entity (grouping channels under named partners)
- [ ] Template library (6 starter templates)
- [ ] Custom label system + auto-tagger
- [ ] Smart default routing (one-question setup)
- [ ] Test-first gate for new users
- [ ] Cross-platform send targeting UI (tag + partner + manual)
- [x] Timezone-aware scheduling UI
- [ ] Delivery notifications (email on every send outcome)
- [ ] Announcement approval workflow (optional per org, per Space)
- [ ] **Spaces (§16):**
      - Space creation, archival, and management
      - Space membership with per-Space roles (Admin/Operator/Drafter/Viewer)
      - Channel-to-Space assignment (primary + shared)
      - Invite flow with Space role assignment
      - Cross-Space send (Org Admin)
      - Spaces scoped to announcement history, analytics, and approval chains
- [ ] **Seats model:** billed per seat, 90%/100% banners, overage billing
- [ ] **SSO:** Google Workspace OAuth (every plan). The Microsoft button was removed from sign-in and sign-up on 2026-12-21.
- [ ] Audit log (cross-Space, immutable, 2-year retention)
- [ ] Global suppression list
- [ ] All existing features in multi-tenant mode
- [ ] **Internal Admin Panel (§44) — Phase 1 requirement:**
      - Plan configuration UI (seat price, allowances and credit rates, no code deploy needed)
      - Per-org override (allowances, expiry)
      - Trial management (extend, reset, pause/resume, convert)
      - Pricing tools (credits, overage waive, force plan change)
      - Feature flags (global + per-org overrides)
      - Org management (suspend, delete with dual approval)
      - Impersonation (read-only, MFA required, full audit trail)
      - Cross-org analytics dashboard
      - Internal audit log (append-only, permanent retention)
      - Admin panel auth (separate credential store, MFA mandatory, IP allowlist)
      - Plan limits and prices are settings staff edit, not hardcoded constants (the original `plan_configs` table was replaced by the seat plan, ADR 0020)

### Phase 2 — High-Reach Platforms + Reliability
- [ ] Microsoft Teams: Bot Framework + pending-approval state + Adaptive Cards
- [ ] Google Chat: Chat API + pending-approval state + Business Plus warning
- [ ] WhatsApp: Twilio BSP + Meta verification UI + template management +
            virtual number option + save-contact onboarding step + session tracking +
            broadcast list splitting (256 limit)
- [ ] Email: SendGrid + HTML renderer + SPF/DKIM wizard + bounce management +
          unsubscribe link (legal) + GDPR consent note + subject line + email health
- [ ] Channel health monitoring (all platforms) + disconnect notifications
- [ ] Mattermost: version check + outgoing webhook for firewall-friendly inbound +
              admin IT request flow
- [ ] **Announcement acknowledgment & follow-up reminders (§19):**
      - "Request acknowledgment" toggle in composer (§8.6)
      - Per-platform ack mechanisms: button (TG/WA/Line/Viber), reaction (Slack/Mattermost/Discord),
        card button (Teams/GChat), signed email link, SMS keyword reply
      - "We need more time" extension button
      - Partner-level deduplication (one confirm from any channel = partner done)
      - Progress dashboard: confirmed / needs extension / no response
      - Automatic follow-up scheduler (interval, deadline, max cap)
      - Manual controls: mark done, send now, remove from tracking, end reminders
      - Deadline-passed summary email + post-deadline manual send option
      - CSV export of full acknowledgment report
- [ ] Shared sender display name + logo
- [ ] Mobile-responsive dashboard (send/approve/view): built, ticked after the real-phone check
      - Built for phone widths (375 and 390 px) in the web app: a "Needs you" list on the dashboard,
        approve and send back (with an optional note) on the announcement page, reply to a partner,
        reminder progress, and a collapsible settings menu
      - Deferred: push notifications (§37.3), installable app / PWA, biometric re-authentication (§37.4)
      - Not yet checked on a physical phone
- [ ] Alert destinations + visual routing rules builder
- [ ] Bidirectional reply: "Reply to partner" button in ops card → sends to source
      channel in original thread; internal notes vs partner replies clearly separate;
      full conversation thread visible in ops card; Linear/Jira `[customer-reply]` label
      routing; optional closing message on resolve
- [ ] Monitoring per-channel enable/disable with noise threshold slider
- [ ] Monitoring activity log per channel (received/classified/ignored breakdown)
- [ ] Linear + PagerDuty integrations
- [ ] Webhook destination + resolve callback
- [ ] Status page auto-detection + partner check-in
- [ ] Invite Admin flow: two variants (send-only vs monitor-enabled)
- [ ] Partner admin detection (surface Telegram group admins)
- [ ] Progressive onboarding prompts
- [ ] Notification preferences UI + Slack ops channel option
- [ ] In-app chat support (Intercom)
- [ ] Email drip for stalled trial users

### Phase 3 — Regional + SMS + Billing
- [ ] SMS: Twilio + 10DLC registration pending-state UI + STOP compliance +
         org name enforcement + international delivery warning
- [ ] Line: Messaging API + verified account + deep link + Flex Messages
- [ ] Viber: Business API + deep link
- [ ] Rocket.Chat: token connect + outgoing webhook
- [x] Payments through the `PaymentProvider` interface (Flutterwave) + credit wallets (replaces the Stripe four-tier plan, ADR 0020 and 0021)
- [ ] BYOK (Anthropic API key)
- [ ] Usage dashboard (channels, AI, email, SMS)
- [ ] In-app upgrade prompts at quota limits
- [ ] Jira integration
- [ ] Demo mode → signup conversion tracking

### Phase 4 — AI Agents and advanced controls
- [ ] Branded WhatsApp number (Meta Cloud API direct)
- [ ] Branded Line Official Account (own verified account)
- [ ] Branded Viber Service Account
- [ ] Managed branded Telegram bot (no BotFather)
- [ ] Custom email sender domain + full DMARC
- [ ] SSO (SAML / Okta) + SCIM provisioning (every plan)
- [ ] Audit log compliance export
- [ ] White-label (custom domain)
- [ ] Pre-built status page connectors (Datadog, New Relic)
- [ ] Discord as inbound message source
- [x] MFA enforcement for all org members (organisation setting; members who sign in with a password must set up two-factor before they can use the app; sign-ins through Google or SAML follow that provider's own rules)
- [ ] **MCP Server (§43.2):**
      - ChannelOps as an MCP server endpoint
      - Tools: create_announcement, send_announcement, get_delivery_status,
        list_channels, check_ack_progress, add_channel
      - Auth: API key scoped to org + Space
      - Published to MCP server directory
- [ ] **Native AI Agent — trigger → draft (§43.3):**
      - PagerDuty: P0/P1 incident → auto-draft with severity + service context
      - incident.io: incident declared → auto-draft using affected_services + severity
      - Datadog: monitor alert → auto-draft with metric + priority context
      - Grafana: alert rule fired → auto-draft with dashboard link + labels
      - GitHub Releases: new release tag → auto-draft changelog announcement
      - Generic webhook: any system → configurable prompt template with {{field}} interpolation
      - All drafts land in approval queue — agent never sends autonomously without opt-in
      - On-call approver notification: push + email; escalation to second admin after 30 min
- [ ] **Conversational interface (§43.4):**
      - Natural language query: "which partners haven't acked the upgrade?"
      - Natural language send: "send yesterday's announcement to APAC partners only"
      - Scoped to operator's Spaces (cannot query or send outside their access)
      - Powered by Claude claude-sonnet-4-6 with function-calling against internal API

---

## 18. Friction Audit — Known Churn Points & Mitigations

| #   | Friction Point                                               | Root Cause                                                   | Mitigation                                                   |
| --- | ------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------ |
| 1   | Trial requires credit card                                   | High commitment before value seen                            | 14-day trial, no card required                               |
| 2   | 11 platform buttons = choice paralysis                       | Too many options on signup                                   | Platform selection wizard: ask which platforms first, show only those |
| 3   | Sandbox requires a separate test channel                     | Customer must set up a test destination                      | Sandbox auto-created per platform — Slack channel, TG DM, email to self, etc. |
| 4   | Slack: user is not workspace admin                           | Person who wants tool ≠ installer                            | Request-install flow: email link to IT, OAuth auto-completes under requester's account |
| 5   | Slack: 100+ channel picker unusable                          | No search                                                    | Search/filter in picker; auto-tagger async                   |
| 6   | Slack: IT rejects broad OAuth scopes                         | All scopes requested at install                              | Progressive scopes: minimal install, in-app re-auth per feature |
| 7   | Teams: tenant admin approval takes days/weeks                | IT change management process                                 | Show timeline expectation; "While you wait, connect Telegram" prompt |
| 8   | Teams: cross-tenant external channels are complex            | Teams Premium required for shared channels                   | Document limitation; recommend inviting partner as guest instead |
| 9   | Google Chat: admin approval required                         | Workspace app policy                                         | Same pending-state UI as Teams                               |
| 10  | Google Chat: external guests need Business Plus              | Workspace tier limitation                                    | Surface at connection time with recommended alternatives     |
| 11  | WhatsApp: Meta verification takes 1–3 days                   | External regulatory process                                  | Progress tracker + "while you wait" prompts for other platforms |
| 12  | WhatsApp: no business phone number                           | Customer doesn't have dedicated ops number                   | Instant virtual number via Twilio for $2/mo                  |
| 13  | WhatsApp: first message silently rejected (no session)       | 24-hour session window + template enforcement                | Pre-submitted templates + dispatcher auto-selects template; operator sees it in delivery log |
| 14  | WhatsApp: partners don't receive messages (unsaved number)   | Anti-spam contact requirement                                | "Save contact" step after WhatsApp goes live; shareable wa.me link |
| 15  | WhatsApp: group invite more complex than Telegram            | Admin must save number first                                 | Invite flow generates pre-filled WhatsApp message link for admin |
| 16  | WhatsApp broadcast lists capped at 256                       | Platform hard limit                                          | Auto-split into multiple lists transparently                 |
| 17  | Branded Telegram bot: BotFather too technical | Non-technical operators fail                                 | We provision the bot; customer types a name                  |
| 18  | External admins won't add unknown bot                        | No trust signal                                              | Invite page shows customer logo + name; send-only vs monitor-enabled honesty |
| 19  | Invite page misleads: "can't read messages" when monitoring is on | One invite variant for both cases                            | Two invite page variants auto-selected based on `monitor` flag |
| 20  | Customer doesn't know who the group admin is                 | Long-running partner groups                                  | Bot detects admins via platform API; dashboard surfaces them |
| 21  | Email hits spam on shared domain                             | No SPF/DKIM on shared sender                                 | Custom domain for every customer; SPF/DKIM wizard with live DNS verification |
| 22  | Email with custom domain still hits spam without DNS records | Customers skip DKIM setup                                    | Guided step-by-step with live record detection; sends blocked until all 4 records verified |
| 23  | No unsubscribe link in emails                                | Legal requirement missed                                     | Mandatory unsubscribe footer on every email; auto-adds to suppression list |
| 24  | Bounced emails silently stay on list                         | No bounce management                                         | Hard bounce → auto-remove + notify; soft bounce → retry 2x then flag |
| 25  | GDPR: no consent acknowledgment when adding emails           | Compliance risk for customer                                 | Consent checkbox when importing addresses                    |
| 26  | US SMS blocked by carriers without 10DLC                     | A2P compliance requirement                                   | We register on customer's behalf; 1-2 day pending state with clear UI |
| 27  | SMS recipients don't know who's texting                      | Unknown number looks like spam                               | `[Org Name]` prefix enforced by formatter — never optional   |
| 28  | SMS STOP opt-out not handled                                 | Legal requirement                                            | Twilio STOP auto-handled; shown in list health display       |
| 29  | Mattermost: API version incompatibility                      | Self-hosted instances may be old                             | Version detected at connection; clear error with upgrade instruction |
| 30  | Mattermost: inbound monitoring blocked by firewall           | Inbound connections rejected                                 | Outgoing webhook from Mattermost to our API — firewall-safe  |
| 31  | Mattermost: customer isn't the admin                         | Same as Slack                                                | IT request-connect flow generates admin instruction email    |
| 32  | No test before first production send                         | Nothing enforces safe first use                              | Test-first gate: test is primary action, skip is secondary   |
| 33  | Bots/tokens removed or expired silently                      | No post-connection health check                              | Per-tick health checks; disconnect notification; skip + report in delivery summary |
| 34  | Failed sends at 3am unnoticed                                | No notification system                                       | Email on every failure; opt-in Slack ops channel             |
| 35  | 250 channels with no grouping = unmanageable                 | Flat channel list                                            | Partner entity groups channels under named partners; send targeting by partner |
| 36  | Managing channels across 11 platforms = overwhelming         | No unified view                                              | Partner-centric dashboard; filter by platform, tag, partner, status |
| 37  | No approval before send                                      | Operator mistakes reach real partners                        | Optional approval workflow: Operator submits → Admin approves → Send |
| 38  | Reminder: who clicks Done when multiple people in group      | Group confusion                                              | "Designated contact" + "one confirmation covers your team" in message text |
| 39  | Reminder: Slack ✅ ack non-obvious                            | Recipients don't know what to do                             | Always include explicit "👉 React with ✅ to confirm" in reminder |
| 40  | WhatsApp reminders fail silently after 24h                   | Session expiry                                               | Dispatcher checks session and uses template automatically    |
| 41  | Email ack requires login                                     | Friction for external recipients                             | Signed token URL — one-click, no login                       |
| 42  | SMS 160-char limit truncates announcements                   | Rich content too long                                        | Auto-generated short-form SMS variant with link to full version |
| 43  | Scheduled time timezone confusion                            | "9am — 9am where?"                                           | Always show timezone name in UI; stored in UTC               |
| 44  | Rate limits cause bulk send failures                         | 250 channels → API limits                                    | Per-platform rate limiting in dispatcher queue               |
| 45  | Pricing cliff between tiers | Forces sales conversation | Resolved: one seat plan (ADR 0020, 0029) |
| 46  | First payment too large for trial conversion | First payment too large                                      | Resolved: one seat plan (ADR 0020, 0029) |
| 47  | Demo mode draft lost on tab close                            | No persistence without account                               | localStorage draft; "Welcome back" restore on return         |
| 48  | Mobile deferred to Phase 4                                   | Features before reach                                        | Mobile-responsive send/approve/view in Phase 2               |
| 49  | Audit log deferred to Phase 4                                | Not treated as day-1 need                                    | Basic audit log in Phase 1                                   |
| 50  | Feature banners become nagging                               | No dismissal limits                                          | Dismissible, 7-day cooldown, one active at a time            |
| 51  | No support for setup questions                               | Self-serve only at $99-$799                                  | Intercom in-app chat for paid plans                          |
| 52  | Account compromise sends to all partner channels             | No MFA                                                       | TOTP MFA for Owner; enforcement for all members is an organisation setting that blocks a password member until they set it up |
| 53  | Non-tech user doesn't know what a "bot token" is             | Technical term shown in UI                                   | Never surface "token" in non-admin flows; IT request flow handles Mattermost/Rocket.Chat entirely |
| 54  | DNS record setup (SPF/DKIM) is foreign to non-developers     | Requires DNS knowledge                                       | "Send setup to IT" button generates complete email with every record pre-filled; IT doesn't need a ChannelOps account |
| 55  | "How do I add my partners' emails/phone numbers?" — no answer visible | Recipient import is undocumented in UI                       | CSV template downloadable from every list; manual entry + CRM sync clearly surfaced at list creation |
| 56  | CSV column format unknown — user guesses wrong               | No template provided                                         | Always offer "Download CSV template" first; importer shows preview + row-level errors before committing |
| 57  | "What do I tell my partners they need to do?" — nowhere answered | Recipient onboarding not in product                          | §5.15 partner instructions; auto-generated shareable kit per platform shown after each channel connects |
| 58  | WhatsApp "save our number" step has no tooling               | Operator must compose this themselves                        | One-tap wa.me deeplink auto-generated; shareable by email, Telegram, or PDF download |
| 59  | Multiple pending states at once (WhatsApp Meta + 10DLC + DNS) is confusing | No unified view                                              | "Getting ready" widget on dashboard consolidates all pending items in one list with status and ETA |
| 60  | "Add bot to WhatsApp group" instruction is technical for non-tech admins | Instructions assume tech familiarity                         | Invite Admin generates human-language message with one-tap deeplink; admin doesn't need to understand what a bot is |
| 61  | Empty dashboard on first login — user doesn't know where to start | No guided entry                                              | Interactive 3-step checklist: Connect → Test → Send. Stays in sidebar until complete, then disappears |
| 62  | UI says "channel" everywhere — WhatsApp users think "group"  | Platform language mismatch                                   | UI adapts vocabulary to platform: "group" for WhatsApp/Telegram/Line/Viber, "channel" for Slack/Teams, "list" for Email/SMS |
| 63  | Slack sandbox channel created as public — visible to whole workspace | Not scoped correctly                                         | Sandbox created as private channel; only the connecting operator is added |
| 64  | UI says "OAuth" — non-tech users don't know what it means    | Technical jargon                                             | Never say "OAuth" in customer-facing UI. Say "Connect your account" or "Sign in to Slack" |
| 65  | Approval email has no message preview — admin can't decide   | Context missing                                              | Approval email includes full message preview, target channel list, and scheduled time in the email body |
| 66  | "Pre-approved template" in delivery log means nothing        | WhatsApp jargon                                              | Delivery log says "First-contact message used (partner not yet in conversation)" — no template jargon |
| 67  | "10DLC registration" in status page means nothing            | US telecom jargon                                            | Status says "US carrier approval — required before sending to US numbers (1–2 days)" |
| 68  | Operator has no idea what to do after first send             | No guided next step                                          | Post-send screen shows: "Nice — that's your first send. Next: [See what partners reply →]" |
| 69  | CRM sync: operator doesn't know which CRMs are supported or how it works | Feature is vague                                             | CRM sync page shows platform logos (HubSpot, Salesforce, etc.) and a 3-step visual: Connect → Map fields → Auto-synced |
| 70  | Operator panic: "Did my message actually send?" — no confirmation | Success state unclear                                        | Post-send confirmation page shows: green checkmark, channel count, timestamp, and link to delivery log. Also emailed. |
| 71  | New customer shocked: "@ChannelOpsBot" posting in their partner channels | Bot identity is shared; recipients ask "who is this?"        | §5.5.8 branding table shown at connection time so customer knows before they send; every customer gets bot display name + logo |
| 72  | No self-serve path to a fully branded bot | Hard jump from "shared bot" to a branded bot | Branded Reach Add-on at $49/mo: dedicated WhatsApp/SMS number + Telegram bot username. Self-serve, 24h activation |
| 73  | WhatsApp "save our number" deeplink uses ChannelOps number — saved contact says "ChannelOps" not org name | wa.me link pre-fills wrong name                              | The wa.me deeplink encodes the org's display name as the contact name, not "ChannelOps" |
| 74  | Logo settings ask for a URL — non-tech users have a PNG file, not a URL | URL input field assumes technical knowledge                  | Logo field = file upload (PNG/JPG, hosted by us). URL input as secondary option |
| 75  | Signup requires creating a new password — most corporate users have Google/Microsoft accounts | Missing SSO shortcuts                                        | "Continue with Google" at signup from Phase 1 (the Microsoft button was removed on 2026-12-21) |
| 76  | Email verification email delayed by corporate mail filters — user sits waiting | Verification email can take minutes                          | 6-digit OTP alternative to link click; onboarding wizard starts immediately without verification (send blocked until verified) |
| 77  | Trial expiry = full lockout — customer loses all their setup and panics | Abrupt access cut                                            | Trial expiry → read-only mode. Channels stay connected. Upgrade = full access in 60 seconds. No setup lost |
| 78  | Owner leaves the company → account is orphaned               | No successor process                                         | Oldest Admin auto-promoted after 7 days; warning banner when only one admin exists; domain-email account recovery |
| 79  | Annual billing not available — forces monthly risk           | No annual option                                             | Annual billing = 2 months free (pay 10 for 12). Self-serve in billing settings |
| 80  | Cancellation requires contacting support                     | "Call to cancel" wall                                        | Self-serve cancellation from Settings → Billing. No humans required |
| 81  | No data export — customer can't leave even if they want to   | GDPR + trust issue                                           | Settings → Export data → ZIP with all CSVs. Pro-rata refund on annual cancellation |
| 82  | "Broadcasts/mo" in pricing is undefined — does 1 send to 50 channels = 1 or 50? | Ambiguous metric                                             | Definition shown inline: "1 broadcast = 1 send event, any number of channels" |
| 83  | Email/SMS volume limits not visible in pricing table | Credit costs not shown up front | Inline tooltips on each pricing item. Full feature list below pricing |
| 84  | Approval stuck when Admin is unavailable                     | No escalation path                                           | Configurable escalation: auto-escalate to backup approver, or auto-approve after N hours for non-urgent; Urgent flag bypasses wait |
| 85  | Accidental double-send — operator clicks Send twice          | No duplicate guard                                           | Duplicate-send guard: if same announcement was sent to same channels < 2 hours ago, require explicit confirmation |
| 86  | "AI ✦" button in composer is unexplained                     | Jargon                                                       | Renamed to "Improve ✦". Tooltip: "Improve clarity and format for each platform." Side-by-side preview before accepting |
| 87  | Composer toolbar icons are unlabeled (B, I, <>, etc.)        | Icon-only buttons                                            | All toolbar buttons have visible text labels. Icons as secondary decoration only |
| 88  | Discord: non-server-owner can't connect                      | Missing permissions flow                                     | Detect missing Manage Webhooks permission; generate invite for server owner who can approve without a ChannelOps account |
| 89  | No teammate invitation during onboarding                     | Solo operators churn when they leave the company             | After first send, prompt to invite a teammate. Pre-configured as Operator role. Magic link, expires 7 days |
| 90  | First channel connection drops operator back on a blank list | No success moment                                            | Post-connection celebration: "Connected! Send a test message now." Named, visible, one clear next action |
| 91  | Two operators editing the same announcement simultaneously — silent conflict | Last write wins with no warning                              | Presence indicator shows who else is viewing. Conflict dialog on save: Compare / Keep mine / Use theirs |
| 92  | No way to discuss an announcement internally before sending  | Team must use Slack/email sidebar                            | Internal notes field on every announcement — visible to team only, never sent |
| 93  | Reminder has no emergency stop                               | Operator can't pause all reminders instantly                 | "Pause all reminders" global toggle in Settings. Instant effect |
| 94  | Sandbox channel name "#channelops-sandbox" leaks the product name to IT | Customers may not want their IT to know which SaaS they're trialling | Sandbox named after org: "#acmecorp-comms-test" or configured by operator |
| 95  | Rocket.Chat section is one line vs Mattermost's full section | Inconsistent depth                                           | Rocket.Chat mirrors Mattermost section: admin IT request flow, version check, outgoing webhook monitoring setup |
| 96  | No way to know which partners actually did the upgrade after an announcement | Delivery ≠ action. Read receipt doesn't exist                | Announcement acknowledgment (§19): one-click/tap/reaction per platform, tracked per partner, with auto follow-up |
| 97  | Operator must create a separate reminder after an announcement to follow up | Two-step operation for what should be one                    | "Request acknowledgment" toggle in composer (§8.6) starts follow-up cycle from the same send flow |
| 98  | If Acme Corp confirms on Slack, they still get WhatsApp follow-ups | No cross-channel partner deduplication                       | Partner-level acknowledgment: one confirm from any channel marks the whole partner as done (§19.5) |
| 99  | Binary done/not-done — no way for a partner to signal "working on it" | Forces a false negative until they're ready                  | "We need more time" button records extension intent; operator sees it separately from "no response" |
| 100 | Operator has no view of who confirmed vs who ignored after a big send | Delivery log shows sent, not acted                           | Acknowledgment progress dashboard: confirmed / needs extension / no response, per partner, with drill-down |
| 101 | Reminders keep firing indefinitely — partner relationship becomes adversarial | No cap on follow-ups                                         | Max follow-ups setting (default: 3). Reminders stop at cap even if deadline hasn't passed |
| 102 | After deadline, operator has no way to send one final push to non-responders | Automatic reminders stop at deadline                         | Post-deadline "Send one final follow-up" manual action available from the dashboard |
| 103 | Scheduled announcement: ack clock starts at schedule time, not send time — operator confused | Timing ambiguity                                             | Ack clock starts at actual send time; progress dashboard shows "tracking starts when message is delivered" |
| 104 | Discord: webhook cannot read reactions — ack silently broken | Webhook is write-only; reactions require Gateway intents     | Discord always installs a full bot (bot OAuth scope), not just a webhook. Webhook-only available for send-only mode with a visible limitation note |
| 105 | Discord: non-server-owner without Manage Server can't install the bot | OAuth bot scope requires broader permissions than webhook    | Detect at OAuth; generate server-owner invite with pre-auth URL; owner doesn't need a ChannelOps account |
| 106 | WhatsApp circular bootstrap: can't send "save our number" link via ChannelOps before number is saved | Partners haven't saved the number yet                        | On WhatsApp go-live, prompt operator to choose a bootstrap channel: personal WA, email, or temporary ChannelOps Email list |
| 107 | Invite page URL shows "channelops.io" — erodes customer's brand with external partners | Shared domain exposes product name                           | Company subdomain (acmecorp.channelops.io) and white-label domain (connect.acmecorp.com) open to every customer once built |
| 108 | Price jump between tiers with no intermediate option | No tier between them | Resolved: one seat plan (ADR 0020, 0029) |
| 109 | Mattermost: very locked-down environments block even outbound HTTPS by IP | Firewall policy stricter than port-level                     | Publish static IP range for webhook receiver; IT request email includes IP range for allowlisting |
| 110 | No "exclude" option in send targeting — operator must deselect manually from large lists | Additive-only selection model                                | "Exclude" option in send targeting: "send to all [partners] except [PartnerX]" |
| 111 | Slack reactions:read scope not added when announcement ack is enabled — ack silently fails | Scope table only mentions standalone reminders               | reactions:read added to progressive scope request when either reminders OR announcement ack is enabled |
| 112 | Anyone in a group can tap Done — designated contact not enforced | No mechanism to require the right person                     | Optional "Designated contact enforcement" per ack config; non-designated taps are rejected with an in-channel message |
| 113 | Bot stays in WhatsApp/Telegram groups after partner is suppressed — silent ghost member | Suppression only stops sends, doesn't clean up membership    | Post-suppression prompt: "Bot is still a member of 2 groups — remove it?" One-click bot leave; WhatsApp sends farewell before leaving |
| 114 | Standalone reminder + announcement ack running simultaneously on same channels = two "please confirm" messages | Separate systems with no awareness of each other             | Conflict detection at ack-config creation; prompt to pause one or merge; enforced 4h gap if both kept active |
| 115 | "Improve ✦" side-by-side shows full text in both panels — operator must read everything to find the change | No diff highlighting                                         | Inline diff highlighting: green for additions, strikethrough for deletions, within the improved-version panel |
| 116 | No multi-language support — Line/Viber partners in Japan/SEA receive English-only announcements | Product is English-only                                      | Multi-language variant support: tag channels by language; AI drafts translation; operator reviews; per-language payload sent to matching channels |
| 117 | Annual renewal catches customer by surprise — card expired, sends stop mid-campaign | No renewal warning cadence                                   | Renewal warning emails at 30 days and 7 days before billing date; 3-retry grace period (7 days) before read-only mode; queued scheduled sends held and fired on payment restore |
| 118 | Agency managing 5 clients must maintain 5 separate logins and switch accounts manually | No multi-org support                                         | Open question §22 Q27 — not offered yet; single-login org switcher is a Phase 4 candidate |
| 119 | No partner offboarding documented anywhere — partners never removed from channels | Platform considers partner gone, channels still have bot     | §5.14 partner offboarding flow: suppress → prompt to remove bot from groups → leave command sent; re-adding requires Invite Admin flow |
| 120 | Invite page says "Powered by ChannelOps" even for paying customers | Shared branding on a paid plan | Company subdomain (acmecorp.channelops.io) with "Powered by ChannelOps" minimised to a small footer link once built; white-label domain for every customer once built |
| 121 | Monitoring is buried as a one-line checkbox — operator doesn't know what it does or what to expect | Monitoring UX not documented                                 | §11.2 full monitoring section: what gets classified vs ignored, noise threshold slider, activity log per channel, invite page variant auto-update |
| 122 | Team has to switch to Telegram/WhatsApp/Slack to reply to a partner question — defeats the ops channel | No reply path from ops destination back to source            | Bidirectional reply (§11.3): "Reply to partner" modal in every ops alert; reply lands in original thread; ops card shows full conversation history |
| 123 | Internal team discussion in the ops thread gets accidentally sent to the partner | Thread reply and partner reply are the same action           | Internal notes (thread replies) vs partner replies (explicit button/modal) are visually distinct and technically separate paths |
| 124 | Team member using Linear to triage has no way to reply to the partner without switching apps | No Linear→partner channel bridge                             | `[customer-reply]` label on Linear/Jira comments triggers ChannelOps to send that comment to the partner channel |
| 125 | No way to see what a monitored channel has been receiving — operator blind to classification quality | No monitoring activity view                                  | Per-channel activity log: last 7 days, received / classified / routed / ignored counts + per-message classification with override option |
| 126 | Team doesn't know who is handling which partner question     | No assignment or ownership on alerts                         | "Assign →" action on every ops alert card; assigned user gets notified; ops card shows who owns it; filter by assignee in ops channel |
| 127 | Plan downgrade removes channel access immediately — operator loses data and panics | No graceful offboarding path on downgrade                    | No channel limit, so a change of seats never removes channel access (ADR 0020, 0029) |
| 128 | Viewer role gives no useful access — they can't see ops alerts or monitoring, so why exist? | Role description was too thin                                | Viewer can read delivery logs, ops alert cards and conversation threads (view only), monitoring activity log, and health status — useful for managers who need visibility without send access |
| 129 | WhatsApp group monitoring silently misses all messages that don't @-mention the bot | WhatsApp Business API only delivers group messages directed at the bot | WhatsApp group monitoring disabled by default with clear explanation; monitoring toggle hidden for WA groups with explanation; Telegram recommended for reliable inbound monitoring |
| 130 | WhatsApp ack follow-up after session expiry silently loses the button — partner gets text with no tap target | Interactive button templates require separate Meta approval beyond standard templates | Interactive ack template (with postback buttons) submitted as a distinct template type at account approval; both standard and interactive templates pre-approved before any ack campaign can fire |
| 131 | Farewell message sent on WA group leave fails if session is expired — bot sends nothing and leaves silently | No farewell template pre-approved                            | "This announcement channel has been closed" farewell included in the standard template set submitted at account approval |
| 132 | External admin clicks "Decline" on invite page — operator never knows | No decline event recorded or notified                        | Decline triggers immediate notification to operator; invite status changes to "Declined" in dashboard; new invite can be generated; follow-up prompt offered |
| 133 | Conflict detection only fires when ack-config is created — not when a standalone reminder is added after an ack is already active | Conflict detection was one-directional                       | Detection runs in both directions: creating either Pattern A or Pattern B checks the other is already running on the same channels |
| 134 | Slack workspace import tries to import 35 channels — unclear which are added | No selection step in the import picker | Import shows a selection step; customer picks which channels to import; never silently truncates |
| 135 | Admin edits announcement content during approval without operator knowing | No audit trail of admin edits shown to operator              | Operator notified when Admin changes message body (not just metadata); diff view shown in notification; change recorded in audit log |
| 136 | Scheduled announcement misses its send time because approval wasn't given — work is lost | Expired announcements were silently deleted                  | Expired announcements preserved in draft with "missed scheduled time" state; operator sees prompt to reschedule and resubmit; no work lost |
| 137 | Operator discovers a wrong message was sent and has no way to stop remaining sends | No emergency stop existed                                    | "Pause all sends" global toggle in Settings → Emergency stop; also in top nav; holds queued sends, pauses reminders and ack follow-ups; sends already dispatched cannot be recalled |
| 138 | Line group admin receives invite but has no instructions — doesn't know what to do | Line had no partner kit unlike WhatsApp                      | Line partner kit added to §5.15: ready-to-forward message with human-language instructions and deep link for the group admin; shareable via email or Line DM |
| 139 | "Improve ✦" fails silently when Anthropic API is unavailable | No fallback state documented                                 | Clear error with [Retry →] and [Send as-is] options; if quota exhausted, shows specific upgrade prompt; operator can always send without AI |
| 140 | Ack progress shows 6 "no response" but operator confirmed all verbally — must click "Mark as done" 6 times | No bulk action on ack dashboard                              | Multi-select checkboxes on ack dashboard; "Mark all as done" and "Remove all from tracking" bulk actions on selected partners |
| 141 | Reaction polling on 250 Slack channels approaches API rate limits | High-volume ack polling not designed for                     | Reactions batched per workspace; polling interval auto-extends to 5 min if rate limit approached; dashboard note shown; no silent failures |
| 142 | Viber Business messages are not free — customer discovers per-message cost after connecting | Viber pricing not disclosed                                  | Cost estimate shown before enabling Viber connection; per-message rate range displayed; opt-in required before any send; cost is transparent not absorbed |
| 143 | Branding table buried in WhatsApp section — customers on Slack-only setups never see it | Table placed in §5.5 (WhatsApp) not §5.0                     | Reference added at §5.0 level pointing to §5.5.8; customers are directed to read it before investing in any platform setup |
| 144 | Endpoint monitor auth fails silently — operator enters wrong token, gets 401, has no idea why | No debug tooling for monitor setup                           | "Test now" fires one live poll and returns the full raw response (status code, headers, body) before saving; operator sees the 401 and fixes the token in the same screen |
| 145 | JSON path syntax is unfamiliar — operator writes `data["error_count"]` instead of `data.error_count` and the check never fires | No guidance on path format                                   | Auto-detect reads the last test response and lists all available field names by type; operator picks from a list, never types a path manually |
| 146 | Partner alert text defaults to internal field paths — partner receives "data.error_rate = 0.23" with no context | Auto-generated message exposes implementation details        | Operator-customisable per-monitor partner alert text; default is a plain-language template using the check's `unhealthy_message`; raw field path never shown to partner unless operator puts it there |
| 147 | Flapping endpoint spams ops channel — endpoint bounces healthy/unhealthy 10 times in 20 minutes | No flap detection                                            | After 3 transitions within 10 minutes: alerting paused for 30 min, single "endpoint is flapping" notice sent; monitor still polled; results still recorded; no silent data loss |
| 148 | Endpoint monitor mapped to a partner but partner has no channels connected — alert fires to nowhere | Alert destination validation only at alert time              | At monitor save time: if `alert_partner_channel = true` but partner has no connected channels, show a warning; save is allowed but a banner explains where the alert will not go |
| 149 | Operator configures 20 endpoint monitors; poll volume × channel senders approaches Slack rate limits | High-volume endpoint alerting not accounted for              | Endpoint alert dispatch uses the same rate-limit queue as announcement dispatch; per-workspace Slack sends are throttled; backpressure logged; no silent failures |
| 150 | Endpoint returns XML but with `Content-Type: text/plain` — operator sees no XPath options and is confused | Misconfigured or legacy API returns wrong MIME type          | Format override dropdown appears whenever Content-Type is absent or unexpected; operator selects the actual format manually; UI re-parses the cached test response body under the new format immediately |
| 151 | XPath expression written correctly but XPath 2.0 syntax used — evaluator silently returns no nodes and check always passes | Server-side evaluator only supports XPath 1.0                | XPath field shows "XPath 1.0" label with a one-line syntax note; "Test pattern against last response" validates the expression client-side using an XPath 1.0 engine and shows no-match warning before save |
| 152 | Array check configured against an endpoint whose response structure changes — array field renamed or removed — check silently passes because the array is now empty | No schema-change detection                                   | When an array check has zero items to evaluate, it is flagged as `indeterminate` rather than passing silently; ops channel receives a "check returned no data — verify endpoint structure" notice; check is not counted as healthy |
| 153 | Operator wants "alert if more than 2 services are degraded" but configures `any item` instead of `count where > 2` — gets false positives after just 1 degraded service | Two check modes look similar but behave very differently     | Check builder preview panel always shows the item-by-item evaluation result and the overall pass/fail before saving; mode descriptions include a plain-English "when would this alert?" sentence so operators understand the difference before they commit |

**Spaces friction:**

| #   | Friction Point                                               | Root Cause                                                   | Mitigation                                                   |
| --- | ------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------ |
| 154 | New operator doesn't understand what a Space is during onboarding | Concept is unfamiliar; they just want to send a message      | Space is named during onboarding with examples ("Tech Ops", "Marketing") — the concept is introduced through action, not explanation |
| 155 | Operator adds a channel then can't find it because it went into a different Space | Channel assignment is Space-scoped but not always obvious    | Channel add modal always shows the destination Space and allows switching before confirming: "Adding to: Tech Operations ▾ [Change]" |
| 156 | Team member can't see an announcement the operator can see   | They're in a different Space — or no Space                   | Blank state shows which Space they're viewing and who to contact: "You don't have access to Tech Operations — contact Alice Chen to be added" |
| 157 | Org Admin sends a cross-Space announcement and it bypasses one Space's approval chain | Cross-Space sends always give Org Admin self-approve authority | Cross-Space send confirmation explicitly states which Spaces have approval requirements and that the Org Admin is self-approving on their behalf |
| 158 | Operator is in 3 Spaces; the composer defaults to the wrong Space | Last-used Space is remembered but not always what they want  | Composer always shows the current Space in the header with a [Switch Space] control; switching closes the draft with a save prompt |
| 159 | Customer hits a Space limit unexpectedly mid-setup | Space limit not surfaced until they try to create            | Resolved: one seat plan (ADR 0020, 0029): there is no Space limit |
| 160 | Customer asks why they can't create a second Space | Limit feels arbitrary | Resolved: one seat plan (ADR 0020, 0029): there is no Space limit |

**AI Agent friction:**

| #   | Friction Point                                               | Root Cause                                                   | Mitigation                                                   |
| --- | ------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------ |
| 161 | Agent draft is created but nobody notices — announcement sits in approval queue for hours | On-call approver didn't see the push notification            | Push notification + email after 5 min + Slack ops channel ping (if configured). Escalation email to second Space Admin after 30 min if not approved |
| 162 | PagerDuty trigger fires but draft quality is poor — the prompt template is too generic | Operator used the default template without customising       | Default template works for most cases; a "test this trigger" button lets operators fire it manually with a sample payload to review draft quality before going live |
| 163 | Agent fires on a P2 alert the operator didn't intend to include | Severity filter was set to "P1 and below" instead of "P0 and P1 only" | Severity filter is shown as explicit checkboxes (not a range slider); confirmation screen before saving shows "This will trigger on: P0, P1, P2" in plain English |
| 164 | Operator enables auto-approve on agent and a malformed draft goes to partners | Auto-approve removes human review                            | Auto-approve requires typing "I understand" and is off by default; the trigger event log records every auto-approved send with the full draft content for post-hoc review |
| 165 | MCP API key scoped to Org was used to send to a Space the caller shouldn't access | API key had no Space restriction                             | API keys are Space-scoped by default; an org-wide key requires an explicit "grant org-wide access" step with an additional confirmation |
| 166 | Conversational query sends to wrong channels because the AI misunderstood the filter | Natural language targeting is ambiguous                      | All conversational sends show the exact matched channel list before confirming — operator sees "18 channels matched" with the full list and must tap Confirm |
| 167 | Operator asks a question and the AI returns a wrong ack count — they act on bad data | LLM hallucination or stale context                           | Conversational responses that include statistics always cite the source: "(from delivery log, updated 2 min ago)". Numbers are fetched from the DB in real-time via function calls, not generated by the LLM |
| 168 | Customer sets up an agent trigger rule incorrectly — fires on every minor alert — gives up on AI agents entirely | No test environment                                          | Trigger test-fire button lets them send a sample payload and review the draft before going live. Onboarding prompts walk through trigger config step by step. |
| 169 | incident.io and PagerDuty both fire on the same incident — partner receives two near-identical announcements | No deduplication across trigger sources                      | Agent trigger event log detects duplicate incident drafts within 5 minutes (same Space, same channels, similar body) and shows "Possible duplicate — review before approving" on the second draft |
| 170 | Grafana alert flaps (fires, resolves, fires) — agent creates 3 drafts in rapid succession | No flap detection                                            | Per-trigger rule: configurable minimum interval between fires (default 15 minutes). If a trigger fires again within the interval, the new event is logged but no draft is created; the operator sees "Suppressed — too soon after last fire (fired 4 min ago)" |

**Internal Admin Panel friction (ChannelOps team, not customers):**

| #   | Friction Point                                               | Root Cause                                           | Mitigation                                                   |
| --- | ------------------------------------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------ |
| 171 | Support agent accidentally changes a plan setting affecting all orgs | No confirmation step for global changes              | Plan configuration changes show "Preview diff" with affected org count before committing. Changes require confirming the number of affected orgs by typing it |
| 172 | Support agent uses impersonation to make a change (e.g., deletes a draft) — customer is confused | Impersonation is read-only in spec but misconfigured | All write actions blocked at API level during impersonation (not just UI). The customer's activity log never shows the support agent's views — only their own actions |
| 173 | Per-org override expires silently — customer's SAML SSO stops working without warning | Override expiry not surfaced                         | Customer emailed 7 days before expiry: "Your custom SSO configuration expires in 7 days". Admin panel shows a banner on the org record: "3 overrides expiring in the next 30 days" |
| 174 | Two support agents extend the same org's trial simultaneously — trial extended twice | No locking on concurrent admin actions               | Optimistic locking on trial_events: second insert within 60 seconds of first is rejected with "trial already extended recently — check the audit log" |
| 175 | Admin panel goes down — support cannot extend a trial or suspend a bad actor | Admin panel on same infra as customer product        | Admin panel is a separate application on separate infrastructure. Customer product outage does not take down admin panel. Admin panel SLA defined separately |

---

## 19. Announcement Acknowledgment & Follow-up Reminders

### 19.1 Overview — Two Patterns

**Pattern A — Standalone reminder (existing)**
Operator creates a reminder independently of any announcement. Good for recurring
check-ins that are not tied to a specific message (e.g., "weekly node health check").

**Pattern B — Announcement with built-in acknowledgment (new, this section)**
When composing an announcement, operator enables "Request acknowledgment" (§8.6).
The announcement goes out with the confirmation mechanism baked in. Follow-up
reminders fire automatically to non-responders on a set interval until everyone
confirms or the deadline passes. One operation, not two.

This section covers Pattern B in full.

**Conflict detection — simultaneous Pattern A and Pattern B on the same channels:**

If a standalone reminder (Pattern A) and an announcement ack follow-up (Pattern B)
are both active and targeting the same channels, recipients can receive two separate
"please confirm" messages within a short window — confusing and potentially
adversarial.

The scheduler detects this in both directions:
- When a new announcement ack (Pattern B) is created, it checks for active standalone reminders (Pattern A) targeting the same channels
- When a new standalone reminder (Pattern A) is created, it checks for active announcement acks (Pattern B) on the same channels

The conflict prompt is identical either way:

```
⚠ You have an active reminder "v3.2 upgrade check" targeting some of the
  same channels as this announcement.

  Sending two separate follow-ups may confuse recipients.

  Options:
  ○ Pause "v3.2 upgrade check" while this announcement ack is active
  ○ Use this announcement ack instead of the standalone reminder
  ○ Continue with both active  (not recommended)

[Choose →]
```

If "continue with both" is selected, ChannelOps ensures at least 4 hours between
any two messages to the same channel from both sources (configurable). The conflict
badge persists on both the reminder and the announcement until resolved.

---

### 19.2 What Goes Out — The Announcement With Acknowledgment

The acknowledgment mechanism is added to every platform variant automatically.
Operators do not write the acknowledgment copy — it is generated from the
announcement title and deadline.

#### Telegram / WhatsApp / Line / Viber — Inline button

```
[Acme Corp] Please complete the v3.2 upgrade before Fri 14 Nov.
Full guide: docs.example.com/v3-upgrade

[Done ✓]   [Need more time]
```

The "Need more time" button is optional — enabled per announcement in the
acknowledgment settings. It records the partner as "acknowledged, needs extension"
rather than leaving them as "no response." This is useful when you need to
distinguish "ignoring us" from "working on it."

After tapping Done, the inline keyboard is replaced with:
```
✓ Confirmed by @johndoe · 12 Nov 14:32
```
Visible to the whole group. Subsequent taps from other members do nothing
(idempotent — the group is already confirmed).

After tapping "Need more time":
```
⏳ In progress — noted by @johndoe · 12 Nov 14:35
   Please confirm when complete.
```
ChannelOps records the extension flag and continues sending follow-ups until
the partner taps Done or the deadline passes.

#### Slack / Mattermost / Discord — Reaction instruction

Buttons are not supported in message content on these platforms.

```
[Acme Corp] Please complete the v3.2 upgrade before Fri 14 Nov.
Full guide: docs.example.com/v3-upgrade

👉 React ✅ to confirm — one reaction from your team is enough.
```

ChannelOps polls `reactions.get` on the message every tick (~2.5 min). The first
✅ from any member of the channel marks the partner as confirmed.

There is no "Need more time" option on reaction-based platforms — the binary
mechanism does not support it. Follow-ups continue until a ✅ is added.

#### Teams / Google Chat — Card button (updates in-place)

Adaptive Card (Teams) / Card v2 (Google Chat) with native action buttons.
When clicked, the card updates in-place — the whole channel sees the state change
without a new message being posted.

```
┌─────────────────────────────────────────────────────┐
│ [Acme Corp logo]  Action Required                   │
│                                                     │
│ Please complete the v3.2 upgrade before Fri 14 Nov. │
│ Full guide →                                        │
│                                                     │
│  [Done ✓]   [Need more time]                        │
└─────────────────────────────────────────────────────┘
```

After "Done ✓" is clicked, the card updates to:
```
┌─────────────────────────────────────────────────────┐
│ [Acme Corp logo]  ✓ Confirmed                       │
│                                                     │
│ Confirmed by John Smith · 12 Nov 14:32              │
└─────────────────────────────────────────────────────┘
```

#### Email — One-click signed link

```
[Acme Corp] Action Required — v3.2 Upgrade (due Fri 14 Nov)

Please complete the v3.2 upgrade before Friday 14 November.
[Full guide →]

─────────────────────────────────────────
[Done ✓ →]   [Need more time →]
─────────────────────────────────────────
```

Each link contains a signed JWT encoding the announcement ID, target ID, and
action. One click — no login, no account. The token is single-use: clicking
again shows "Already confirmed — thank you." Tokens expire at the announcement
deadline + 7 days.

#### Designated contact enforcement (optional)

By default, anyone in the group/channel can trigger the confirmation — "one
confirmation from anyone on your team is enough" is the message.

For high-stakes announcements where only the named account contact should confirm,
operators can enable **Designated contact enforcement** per ack config:

```
[✓] Require designated contact to confirm

    If someone else reacts/taps, show a message:
    "Only the designated contact for [Partner] can confirm this action."

    Designated contact per partner: configured in the Partner settings
```

When enabled:
- Telegram/WhatsApp/Line/Viber: the bot replies to the non-designated user's tap
  with the message above, and resets the button (still pending)
- Slack/Discord/Mattermost: the bot posts a thread reply on the message; the
  reaction is removed by the bot and the ack is not recorded
- Teams/GChat: card stays in pending state; a thread note is posted
- Email/SMS: any response from the designated email/number is accepted; responses
  from other contacts at the same partner domain are noted but do not confirm

This setting is off by default — most use cases want anyone on the partner's side
to be able to confirm.

#### SMS — Keyword reply

```
[Acme Corp] v3.2 upgrade due Fri 14 Nov. Reply YES when done
or LATER if you need more time. channelops.io/r/abc123
```

Inbound keyword matching:
- `YES`, `DONE`, `1`, `COMPLETE`, `COMPLETED` → confirmed
- `LATER`, `SOON`, `WORKING`, `2` → needs extension
- `STOP` → opt-out (always handled regardless of ack flow)

---

### 19.3 The Follow-up Reminder

24 hours after the initial send (or at the configured interval), ChannelOps checks
which partners have not yet confirmed. The follow-up goes **only to unconfirmed
or extension-flagged partners** — confirmed partners receive nothing.

The follow-up is a new message, not a re-post of the original. It references the
original announcement:

**Telegram / WhatsApp follow-up:**
```
[Acme Corp] Following up — have you completed the v3.2 upgrade?
This was due Fri 14 Nov.

[Done ✓]   [Need more time]
```

**Slack follow-up:**
```
[Acme Corp] Reminder: have you completed the v3.2 upgrade?
Due date: Fri 14 Nov.
👉 React ✅ to confirm — one reaction from your team is enough.
```
Posted as a new message in the same channel (not a thread). The original message
with its ✅ instruction already exists — the follow-up reinforces it.

**Email follow-up:**
```
Subject: [Acme Corp] Reminder — v3.2 upgrade (due Fri 14 Nov)

Just following up on our earlier message. Please confirm
when you've completed the v3.2 upgrade.

[Done ✓ →]   [Need more time →]
```

**SMS follow-up:**
```
[Acme Corp] Reminder: v3.2 upgrade due Fri 14 Nov. Reply YES
when done. Details: channelops.io/r/abc123
```

**WhatsApp session handling on follow-ups:**
If the follow-up fires more than 24 hours after the partner's last message, the
24-hour session has expired and a pre-approved template is used automatically.
The button and content are preserved — only the delivery mechanism changes.
The operator sees this in the delivery log; no action required.

---

### 19.4 Progress Dashboard — Operator View

The announcement detail page gains a live progress panel when acknowledgment is enabled:

```
v3.2 Upgrade — Acknowledgment Progress
──────────────────────────────────────────────────────────────────
Deadline: Friday 14 Nov at 5pm London time · 2 days remaining

  ✓ Confirmed  (14 / 22 partners)
    Acme Corp · BlockPartners · TechBuilders · ... 11 more  [Show all →]

  ⏳ Need more time  (2 partners)
    GlobalTech Ltd     flagged by @johndoe  12 Nov 10:00
    BuildCo            flagged by @sarah    12 Nov 11:30

  ✗ No response yet  (6 partners)
    PartnerX           last follow-up: 2h ago
    FastCo             last follow-up: 2h ago
    ... 4 more         [Show all →]

──────────────────────────────────────────────────────────────────
Last follow-up sent:  Today at 14:00 to 8 partners
Next follow-up:       Tomorrow at 14:00 to 8 partners (if still pending)
Follow-ups remaining: 2 of 3 maximum

[Send follow-up now →]   [End reminders →]   [Export report →]
──────────────────────────────────────────────────────────────────
Per-partner actions:
  PartnerX   [Mark as done ▾]  [Send now ▾]  [Remove from tracking ▾]
```

**Per-partner actions:**
- **Mark as done** — manually confirm (partner called, verbal confirmation received). Records who marked it and when.
- **Send now** — immediate follow-up to this specific partner, skipping the timer.
- **Remove from tracking** — removes the partner from the acknowledgment cycle entirely (they won't receive further follow-ups and won't appear as "pending" in the report).

**Bulk actions (when multiple partners are selected):**

```
☑ PartnerX   ☑ FastCo   ☑ BuildCo   [3 selected]

[Mark all as done →]   [Remove all from tracking →]   [Send to all now →]
```

If an operator receives verbal confirmation from multiple partners (e.g., on a call),
they can select all confirmed partners and bulk-mark them as done in one action.
Each bulk mark records the acting operator and a "manual" method flag in the log.

**Deadline reached with some unconfirmed:**

Reminders stop automatically. The dashboard freezes the final state. Operator receives:

```
Subject: ⚠ Deadline passed — 6 partners did not confirm v3.2 upgrade

Confirmed (14): [list]
No response (6): PartnerX · FastCo · [4 more]

[View full report →]   [Send one final follow-up →]   [Export CSV →]
```

"Send one final follow-up" is available as a manual action after deadline,
even though automatic reminders have stopped.

---

### 19.5 One Confirmation Per Partner, Not Per Channel

A partner with multiple channels (Slack + Telegram + Email) is confirmed when
**any one of their channels** sends an acknowledgment. ChannelOps does not require
them to confirm on every channel.

Once Acme Corp confirms on Slack, their Telegram and Email channels are removed
from the pending follow-up queue immediately. They receive no further follow-ups.

This works because channels are grouped under the Partner entity (§5.14). The
confirmation is recorded at the partner level, not the channel level.

If a partner has no partner entity assigned (orphan channel), confirmation is
tracked at the channel level — one confirmation per channel.

---

### 19.6 Key Edge Cases

| Situation                                                    | Behaviour                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------------ |
| Partner taps Done twice                                      | Idempotent — second tap shows "Already confirmed." No duplicate record |
| Partner taps Done after deadline                             | Recorded in log with timestamp. Reminders already stopped. Visible in export |
| Announcement is a scheduled send                             | Acknowledgment clock starts when the announcement is **sent**, not when it's scheduled |
| Announcement is cancelled before send                        | Acknowledgment config is cancelled with it — no reminders fire |
| Same partner in two groups that both receive the announcement | First confirmation (from either group) marks the partner done. Second group receives no further follow-ups |
| Max follow-ups reached before deadline                       | Reminders stop for that partner. They remain in "No response" state in the dashboard. Operator can still send manually |
| Partner's WhatsApp session expires between follow-ups        | Dispatcher auto-selects pre-approved template. No operator action needed |
| Monitoring is off for a channel                              | Ack via button/reaction still works — ack is a webhook event, not a polled read |

**Natural language acknowledgment detection (monitoring integration):**

When monitoring is enabled for a channel, the AI classifier can detect ack-intent
messages in free-form replies — not just button presses. This covers the common
case where someone types "Done", "Confirmed", "Updated ✓", or similar instead of
pressing a button.

The flow:
1. Monitoring classifier receives an inbound message from a monitored channel
2. Classifier detects `category: 'acknowledgment'` with `announcement_id` reference
3. If the announcement has an active ack config, the classifier calls `markAcknowledged`
   with `ack_method: 'natural_language'` and `ack_by: <username/displayname>`
4. The ack dashboard updates in real-time (same as a button press)
5. The partner's row moves from "Pending" to "Confirmed" with a note:
   "Confirmed via message: 'Done, all nodes updated' — @alice, Telegram, 14 Nov 10:23am"

Natural language ack requires:
- Monitoring enabled for the channel (`monitor = true` in targets config)
- An active ack config on the announcement
- Classifier confidence ≥ 0.85 (below threshold: recorded in monitoring log but not
  auto-confirmed; operator sees it in the dashboard with a "Confirm manually?" prompt)

Low-confidence detections appear in the progress dashboard as:
```
⚠ Possible acknowledgment detected (not auto-confirmed):
  Alice Chen wrote "all done on our end" (14 Nov 10:31am)
  Confidence: 72%  [Mark as confirmed →]  [Dismiss]
```

`ack_method` values updated to include `'natural_language'` (classifier auto-detect)
and `'natural_language_manual'` (operator confirmed from low-confidence prompt).

---

### 19.7 Database Schema — Acknowledgment Additions

```sql
-- Acknowledgment config per announcement (created when operator enables tracking)
CREATE TABLE announcement_ack_configs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) UNIQUE,
  org_id          UUID NOT NULL REFERENCES orgs(id),
  interval_hours  INT NOT NULL DEFAULT 24,
  deadline_at     TIMESTAMPTZ NOT NULL,
  max_reminders   INT NOT NULL DEFAULT 3,
  allow_extension BOOLEAN NOT NULL DEFAULT true,  -- enables "We need more time" button
  status          TEXT NOT NULL DEFAULT 'active',
  -- 'active' | 'paused' | 'ended' | 'completed' (all confirmed) | 'deadline_passed'
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per partner per announcement — the unit of acknowledgment
CREATE TABLE announcement_acknowledgments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_id       UUID NOT NULL REFERENCES announcement_ack_configs(id),
  org_id          UUID NOT NULL REFERENCES orgs(id),
  partner_id      UUID REFERENCES partners(id),   -- NULL if orphan channel
  target_id       UUID NOT NULL REFERENCES targets(id),  -- the channel that acked
  platform        TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending',
  -- 'pending' | 'confirmed' | 'needs_extension' | 'removed'
  ack_at          TIMESTAMPTZ,
  ack_method      TEXT,
  -- 'button' | 'reaction' | 'card' | 'email_link' | 'sms_keyword' | 'manual'
  ack_by          TEXT,   -- @username, email, or phone that triggered the ack
  marked_by       UUID REFERENCES users(id),  -- if status set manually by operator
  reminder_count  INT NOT NULL DEFAULT 0,     -- how many follow-ups sent so far
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (config_id, partner_id)   -- one ack record per partner per announcement
);

-- Log of every follow-up send attempt
CREATE TABLE announcement_reminder_log (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  config_id       UUID NOT NULL REFERENCES announcement_ack_configs(id),
  target_id       UUID NOT NULL REFERENCES targets(id),
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  status          TEXT NOT NULL DEFAULT 'sent',  -- 'sent' | 'failed' | 'skipped_session'
  template_used   BOOLEAN NOT NULL DEFAULT false,  -- WhatsApp session-expired path
  error           TEXT
);
```

**Scheduler additions:**

```
{ type: 'ack-followup', orgId, configId }
  — fires on interval for each active ack config
  — checks acknowledgments table for pending/needs_extension partners
  — skips confirmed and removed partners
  — respects max_reminders cap and deadline_at
  — updates reminder_count per acknowledgment row
  — logs each send to announcement_reminder_log

{ type: 'ack-deadline', orgId, configId }
  — fires at deadline_at for each active config
  — sets config status to 'deadline_passed'
  — sends deadline-passed summary to operator
  — does NOT send one final follow-up (operator can do this manually)
```

---

### 19.8 API Routes — Acknowledgment

```
-- Acknowledgment config (operator)
POST   /announcements/:id/ack-config           create/update ack settings
GET    /announcements/:id/ack-config           get current config
DELETE /announcements/:id/ack-config           end all reminders (sets status=ended)

-- Progress (operator dashboard)
GET    /announcements/:id/ack-progress         full progress: confirmed, pending, extension
PATCH  /announcements/:id/ack/:partnerId       mark-done, send-now, remove-from-tracking
POST   /announcements/:id/ack-followup         manual follow-up to all pending now
GET    /announcements/:id/ack-export           CSV download of full acknowledgment report

-- Inbound acknowledgments (no auth — token or signature validated)
GET    /ack/:token                             email one-click confirm (GET renders thank-you page)
POST   /ack/:token                             email "needs more time" (POST from second button)
-- WhatsApp button postbacks → POST /webhooks/whatsapp (existing, extended to handle ack callbacks)
-- Telegram button postbacks → POST /webhooks/telegram (existing, extended)
-- SMS keyword replies      → POST /webhooks/sms (existing, extended to route YES/LATER)
-- Teams card action        → POST /webhooks/teams (existing, extended)
-- Google Chat card action  → POST /webhooks/gchat (existing, extended)
```

---

### 19.9 Post-Deadline Escalation — What Happens When Non-Responders Ignore the Deadline

When the acknowledgment deadline passes with partners still unconfirmed, the
automatic reminder cycle stops. The operator receives the deadline-passed summary
(§19.4). But for high-stakes campaigns — mandatory compliance actions, critical
upgrade deadlines, contractual obligations — "they didn't respond" is not an
acceptable end state. The product provides structured escalation options.

**Escalation configuration (set before or after sending):**

```
Announcement → "SDK v4 Upgrade" → Acknowledgment settings → Post-deadline escalation

  When the deadline passes with unconfirmed partners:

  ○ No action — mark as deadline passed and notify operator (default)

  ● Escalate — do the following:
    ─────────────────────────────────────────────────────────────────
    [✓] Send one final manual follow-up message to non-responders
         Message: [This is a final notice. The SDK v4 upgrade was required
                   by {deadline}. Please confirm completion immediately or
                   contact us at ops@acmecorp.com]

    [✓] Notify the operator's escalation contacts:
         Escalate to: [sarah@acmecorp.com (VP Ops) ▾]  [+ Add]
         Subject:     [6 partners have not confirmed SDK v4 upgrade]

    [✓] Create a ticket for each unconfirmed partner:
         Destination: [Linear ▾]  [Partner Operations ▾]
         Title:       [ESCALATION: {partner_name} has not confirmed {announcement_title}]
         Assign to:   [Auto-assign ▾]

    [✓] Mark unconfirmed partners with an escalation flag in the partner view
         (visible to all operators, not sent to partners)
```

**What the operator sees after escalation runs:**

```
"SDK v4 Upgrade" — Acknowledgment — DEADLINE PASSED
──────────────────────────────────────────────────────────────────
✓ Confirmed (16 / 22 partners)
⚠ Not confirmed — escalated (6 partners):
    PartnerX         Final follow-up sent  ·  Ticket: PLT-612  [View →]
    FastCo           Final follow-up sent  ·  Ticket: PLT-613  [View →]
    GlobalCo         Final follow-up sent  ·  Ticket: PLT-614  [View →]
    ... 3 more

[View escalation report →]   [Export CSV →]
──────────────────────────────────────────────────────────────────
```

**Escalation contacts — a separate config from approvers:**

Escalation contacts are typically a manager or VP who needs to know when partners
are non-compliant. They receive one email per deadline-passed event (not per
partner) with a summary and a link to the acknowledgment report. This is not
a system they need to act in — it is an information notification.

```
Settings → Announcements → Escalation contacts

  Default escalation contacts (used when no per-announcement override is set):

  [✓] Sarah Chen (VP Ops)     sarah@acmecorp.com
  [ ] James Park (Legal)      james@acmecorp.com   ← can toggle per announcement

  [+ Add escalation contact]
```

**Escalation for standalone reminders (Pattern A):**

The same escalation config is available on standalone reminder configs. When the
deadline passes with unconfirmed targets, the escalation runs identically —
final follow-up, escalation contacts notified, tickets created per unconfirmed
target.

**DB addition:**

```sql
CREATE TABLE ack_escalation_configs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id UUID REFERENCES announcements(id),  -- NULL for standalone reminder
  reminder_id     UUID REFERENCES reminder_configs(id),
  org_id          UUID NOT NULL REFERENCES orgs(id),
  send_final_followup BOOLEAN NOT NULL DEFAULT FALSE,
  final_message   TEXT,
  notify_contacts BOOLEAN NOT NULL DEFAULT FALSE,
  create_tickets  BOOLEAN NOT NULL DEFAULT FALSE,
  ticket_provider TEXT,   -- 'linear' | 'jira'
  ticket_project  TEXT,
  ticket_template JSONB,
  flag_partners   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE ack_escalation_contacts (
  id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id   UUID NOT NULL REFERENCES orgs(id),
  name     TEXT NOT NULL,
  email    TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE
);
```

---

## 20. Account Lifecycle

### 20.1 Signup — Minimal Friction

Signup asks for only two things: **work email + password**. Everything else is
collected during onboarding, where it has context.

```
Create your account

Work email:    [ you@company.com          ]
Password:      [ ••••••••••••••           ]

                      [Create account →]

    ─────────── or ───────────

    [Continue with Google →]
```

"Continue with Google" is available from Phase 1. Most corporate accounts use a
Google account and do not want to create a new password. "Continue with Microsoft"
was removed from the sign-in and sign-up screens on 2026-12-21 at the owner's
request; Microsoft Entra single sign-on (above) is separate and stays.

**Personal email soft prompt:**

If the email domain is a known personal email provider (gmail.com, yahoo.com,
hotmail.com, outlook.com, icloud.com), the UI shows a non-blocking soft prompt:

```
  ⓘ You're signing up with a personal email. Most teams use their company email
    so their colleagues can join the same organisation.

    [Use a company email instead]   [Continue with gmail.com →]
```

"Continue with gmail.com" proceeds normally — this is not a hard block. Solo
operators and consultants legitimately use personal email. We collect the intent
signal without creating friction.

**Duplicate organisation detection:**

On the step where the operator enters their organisation name, the system checks
whether any existing account shares the same email domain:

```
  Organisation name: [ Acme Corp ]

  ⓘ We found an existing ChannelOps account with @acmecorp.com addresses.
    Did a colleague already set up your team's account?

    [Request access to the existing account →]   [Create a new account →]
```

"Request access" sends an email to the existing org's Owner and Admins:
"[Name] from @acmecorp.com is requesting access to your ChannelOps account."
They can invite the requester directly from that email. This prevents fragmented
accounts where two people in the same company set up separate workspaces without
knowing about each other.

Domain matching ignores known personal email providers and shared domains.

**Organisation name vs display name:**

At signup, the operator provides two separate names:

```
  Organisation name:    [ Acme Corp                    ]
  ← Internal only. Used in ChannelOps UI and billing.

  Sender display name:  [ Acme Corp Partner Updates     ]
  ← Shown to your partners. This appears as the sender
    name in Telegram, Email subject "from" field, and
    WhatsApp business name.
```

The organisation name is the internal identifier — it appears in the ChannelOps
dashboard, audit logs, and invoices. The sender display name is what partners
see when they receive messages. They are pre-filled the same but can diverge
(e.g., org name "Acme Corp", sender name "Acme Partner Network").

Both names are editable later in Settings → Organisation.

After signup, a short onboarding asks for:
1. Sender display name confirmation (pre-filled from signup)
2. What platforms their partners use (the platform selection wizard — §5.0.1)

No industry, team size, or role questions. That's for analytics, not the product.
We learn what we need through usage.

### 20.2 Email Verification — Without Drop-off

The verification email is sent immediately on signup. But email delivery is not
instant — corporate mail filters can delay it by minutes.

```
Check your inbox

We sent a verification link to you@company.com.

Didn't get it?
  [Resend email →]   or   [Use a code instead →]

The code option sends a 6-digit OTP via email — no link click required.
Works immediately if the full email is delayed.
```

Customers can also start the onboarding wizard immediately without verifying —
they just can't send to real channels until the email is verified. This keeps
them engaged while waiting.

### 20.3 Trial Expiry — Read-Only, Not Locked Out

When a 14-day trial expires:
- Account switches to **read-only mode** — they can browse everything, view logs,
  see delivery history, export data
- Channels stay connected (bots are not removed from groups)
- Sending is disabled — a banner on every send attempt: "Trial ended. Upgrade to
  continue sending."
- Owner receives emails at: day 12 (2 days left), day 14 (expired), day 21 (9 days to deletion)

Upgrade from the banner restores full access in under 60 seconds. All settings,
channels, and history are intact.

### 20.4 Owner Departure — Preventing Orphaned Accounts

When only one Admin/Owner exists, a persistent low-priority banner:

```
ℹ You are the only admin. Add a backup admin to prevent access issues if you change roles.
[Invite admin →]   [Dismiss for 30 days]
```

When the Owner is deactivated (team member leaves), the system:
1. Emails all remaining Admins: "The org Owner has left. Please designate a new Owner."
2. Promotes the oldest Admin to Owner after 7 days if no action is taken
3. If no Admins exist: emails the billing email address with account recovery instructions

**Account recovery:**
Any team member who previously had Admin access can request recovery by verifying
their identity via the domain email. No support ticket required for standard cases.

### 20.5 Collaborative Drafting

When two operators are working on the same announcement at the same time, a
presence indicator shows who else is viewing:

```
👁 Sarah is also viewing this announcement
```

Edits are last-write-wins (not real-time collaborative). If a conflict occurs:
```
⚠ Sarah made changes to this announcement while you were editing.
[View their version →]   [Keep my version →]   [Compare →]
```

An internal **notes field** on every announcement (visible to team members only,
never sent to partners) enables pre-send discussion without external tools:

```
Internal notes:

  Sarah: Can we change the deadline to next Thursday?
  You:   Done — updated above.

[Add note →]
```

---

## 21. Configuration Reference

Everything a customer or implementation team can configure, organised by context.
Most settings have sensible defaults — a customer can ignore this list entirely and
have a working product. Settings only need touching when a default is not right.

**Availability key:** ✓ every customer (one seat plan, ADR 0029)

---

### 21.1 Organisation Settings

| Setting                                        | Default                | Avail | Who         |
| ---------------------------------------------- | ---------------------- | ---- | ----------- |
| Organisation display name                      | Company name at signup | ✓    | Owner/Admin |
| Logo (file upload — PNG/JPG)                   | None                   | ✓    | Owner/Admin |
| Custom email "From" name                       | Organisation name      | ✓    | Owner/Admin |
| Custom email sending domain (SPF/DKIM guided)  | `@org.channelops.io`   | ✓    | Owner/Admin |
| Announcement approval required before sending  | Off                    | ✓    | Owner/Admin |
| Approval escalation — timer before escalating  | 24 hours               | ✓    | Owner/Admin |
| Approval escalation — backup approver          | None                   | ✓    | Owner/Admin |
| Approval escalation — auto-approve after timer | Off                    | ✓    | Owner/Admin |
| Urgent flag bypasses approval wait             | On                     | ✓    | Owner/Admin |
| MFA enforcement for all org members (password sign-ins) | Off                    | —    | Owner       |
| Sandbox channel name                           | `#org-comms-test`      | ✓    | Owner/Admin |
| **Emergency stop — pause all outgoing sends**  | Off                    | ✓    | Owner/Admin |
| **Pause all reminders (global)**               | Off                    | ✓    | Owner/Admin |
| Branded Reach Add-on (dedicated WA/SMS/TG bot) | Off                    | ✓    | Owner       |
| White-label dashboard domain                   | `org.channelops.io`    | ✓    | Owner       |

---

### 21.1a Spaces Settings

**Current Space always visible in the header:**

The active Space name is permanently displayed in the top navigation bar as
a context anchor. On single-Space orgs it is not shown (section 7.0.2). On multi-Space orgs
it is a dropdown that lets the user switch without leaving the current page:

```
[ChannelOps logo]  Tech Operations ▾     [New announcement]  [Help]  [Avatar]
                   ↑ always visible            single-Space = plain text
                   ↑ multi-Space = dropdown    switch = saves current draft first
```

When the user switches Space, any open draft is auto-saved with a toast:
"Draft saved — switched to Marketing." This prevents the common problem of
composing a message and sending it to the wrong Space's channels.

| Setting                                 | Default                  | Avail | Who                         |
| --------------------------------------- | ------------------------ | ---- | --------------------------- |
| Create new Space                        | —                        | ✓    | Owner/Org Admin             |
| Rename Space                            | Space name from creation | ✓    | Owner/Org Admin/Space Admin |
| Archive Space                           | —                        | ✓    | Owner/Org Admin             |
| Approval mode (per Space)               | Off                      | ✓    | Space Admin                 |
| Approval escalation timeout (per Space) | 24 hours                 | ✓    | Space Admin                 |
| Add / remove Space members              | —                        | ✓    | Owner/Org Admin/Space Admin |
| Assign channels to Space                | —                        | ✓    | Owner/Org Admin/Space Admin |
| Share channel from another Space        | —                        | ✓    | Owner/Org Admin             |

---

### 21.2 Team & Access

| Setting                                              | Default | Avail | Who                         |
| ---------------------------------------------------- | ------- | ---- | --------------------------- |
| Invite teammate (email + Space assignment + role)    | —       | ✓    | Owner/Org Admin             |
| Change member's org role (Org Admin / no org role)   | —       | ✓    | Owner                       |
| Change member's Space role                           | —       | ✓    | Owner/Org Admin/Space Admin |
| Deactivate a team member (revokes all Space access)  | —       | ✓    | Owner/Org Admin             |
| Designate backup Owner                               | —       | ✓    | Owner                       |
| Transfer ownership                                   | —       | ✓    | Owner                       |
| SSO configuration (Google, Microsoft OAuth)          | Off     | ✓    | Owner                       |
| SAML 2.0 configuration (Okta, Azure AD, etc.)        | Off     | ✓    | Owner                       |
| SCIM provisioning (auto-create / deactivate via IdP) | Off     | ✓    | Owner                       |
| MFA enforcement for all org members (password sign-ins) | Off     | —    | Owner                       |

---

### 21.3 Platform Connections

#### Slack
| Setting                                              | Default                                                   |
| ---------------------------------------------------- | --------------------------------------------------------- |
| Workspace (OAuth)                                    | —                                                         |
| Which channels to include (search + checkbox picker) | None — operator selects                                   |
| Monitoring scope (channels:history)                  | Off — added when monitoring enabled                       |
| Reaction read scope (reactions:read)                 | Off — added when reminders OR announcement ack is enabled |

#### Microsoft Teams
| Setting                   | Default                                          |
| ------------------------- | ------------------------------------------------ |
| Tenant (Azure OAuth)      | —                                                |
| Which Team + channel      | —                                                |
| IT admin approval request | Generated automatically if user lacks permission |

#### Google Chat
| Setting                  | Default                                          |
| ------------------------ | ------------------------------------------------ |
| Google Workspace (OAuth) | —                                                |
| Which Space              | —                                                |
| Admin approval request   | Generated automatically if user lacks permission |

#### Telegram
| Setting                          | Default                   |
| -------------------------------- | ------------------------- |
| Which group (deep link invite)   | —                         |
| Branded bot username (not built yet) | Provisioned by ChannelOps |

#### WhatsApp
| Setting                                      | Default                           |
| -------------------------------------------- | --------------------------------- |
| Phone number — own number or virtual ($2/mo) | Virtual if no number provided     |
| Group vs broadcast list                      | Operator chooses                  |
| Custom message templates                     | 5 generic templates pre-submitted |
| Own WhatsApp Business number (not built yet) | Meta Cloud API direct             |

#### Email
| Setting                           | Default                          |
| --------------------------------- | -------------------------------- |
| List name                         | Operator defined                 |
| From name                         | Organisation display name        |
| Custom sending domain             | `org.channelops.io`              |
| Subject override per announcement | Auto-set from announcement title |

#### SMS
| Setting                             | Default                                                      |
| ----------------------------------- | ------------------------------------------------------------ |
| List name                           | Operator defined                                             |
| Sender number — shared or dedicated | Shared (dedicated number as a $5/mo add-on)                 |
| `[Org Name]` prefix in all messages | Always on — not optional                                     |

#### Discord
| Setting                                                      | Default                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------ |
| Server + channel (OAuth — full bot install)                  | —                                                            |
| Server owner invite (if connecting user lacks Manage Server permission) | Generated automatically; owner doesn't need a ChannelOps account |
| Send-only mode (webhook, no Gateway intents)                 | Available — shown as a visible limitation; ack and monitoring not available |

#### Mattermost / Rocket.Chat
| Setting                                     | Default                                 |
| ------------------------------------------- | --------------------------------------- |
| Server URL                                  | Operator entered                        |
| Bot token                                   | Operator or IT-provided                 |
| Outgoing webhook URL for inbound monitoring | `api.channelops.io/webhooks/mattermost` |
| Minimum compatible server version           | Mattermost 7.0 / Rocket.Chat 6.0        |

#### Line / Viber
| Setting                                            | Default                   |
| -------------------------------------------------- | ------------------------- |
| Group (deep link invite)                           | —                         |
| Own Official Account / Service Account (not built yet) | Provisioned by ChannelOps |

---

### 21.4 Per Channel (After Connecting)

| Setting                    | UI label                               | Default                             | Effect                                                       |
| -------------------------- | -------------------------------------- | ----------------------------------- | ------------------------------------------------------------ |
| Display name               | Display name                           | Imported from platform              | Shown in dashboard and send history                          |
| Tags / labels              | Tags                                   | Auto-suggested, operator confirms   | Used in send targeting ("Send to: [partners]")               |
| Partner assignment         | Partner                                | None                                | Groups channel under a named partner                         |
| Monitoring on/off          | **See partner replies**                | Off                                 | Whether messages from this channel are read, interpreted, and sent to your team. Invite page variant updates automatically when turned on |
| Monitoring noise threshold | **Sensitivity**                        | Balanced                            | Slider: "only clear questions" → "anything non-trivial." Adjust if getting noise or missing real messages |
| Bidirectional reply        | **Let your team reply to partners**    | On when "See partner replies" is on | Whether a Reply button appears on partner messages. Turn off for view-only |
| Closing message on resolve | **Send a "resolved" note to partners** | Off                                 | If on, sends a brief close message to the partner channel when marked resolved |
| Send-only flag             | (derived from monitoring setting)      | Off                                 | Controls which invite page variant external admins see — set automatically |
| Environment                | **Live / Test**                        | Live                                | Test channels receive test sends; Live channels receive real sends |

**First-time discovery prompt when adding a channel:**

When an operator adds their first channel, a one-time prompt surfaces the
"See partner replies" feature — without requiring the operator to find the
setting themselves:

```
Channel added: Operations Telegram Group ✓

Want to see when partners send you messages in this channel?
ChannelOps can read incoming messages and send the important ones to your team.

[Yes — see partner replies →]   [No thanks, send-only]
```

This appears once per channel. The setting can be changed at any time from
the channel settings page.

**Channel list search:**

With 50–250+ channels, a search bar is essential. The channel list (Settings →
Channels, and the send targeting panel) provides real-time search that matches
on: channel name, platform, partner name, tag, and phone/email identifier.

```
Settings → Channels

  [🔍 Search channels, partners, tags...        ]   [Platform ▾]  [Status ▾]  [+ Add channel]

  Showing 38 of 78 channels matching "acme"

  Acme Corp Slack                   Slack     Acme Corp      production  ●●●●●
  Acme Corp Telegram                Telegram  Acme Corp      production  ●●●●○
  Acme Corp WhatsApp                WhatsApp  Acme Corp      production  ●●●○○  ⚠ template fallback
  Acme APAC (Telegram)              Telegram  Acme APAC      production  ●●●●●
  ...
```

Search operates on the full channel list, not just the visible page. Results
update as the operator types (debounced 150ms). The "Select all matching filter"
in bulk operations selects all search results, not just what is visible.

**Bulk channel operations:**

Customers with 50+ channels need to act on groups at once. Hovering any channel
row reveals a checkbox. "Select all matching filter" selects every channel matching
the current search or filter (not just the visible page).
A confirmation step lists how many channels will be affected before committing.

| Bulk action                 | How to trigger                                      | What it affects                                              |
| --------------------------- | --------------------------------------------------- | ------------------------------------------------------------ |
| Apply tag                   | Multi-select → [Tag ▾] → pick or create             | Adds tag to all selected channels                            |
| Remove tag                  | Multi-select → [Tag ▾] → [Remove: tagname]          | Removes tag from all selected                                |
| Assign to partner           | Multi-select → [Assign partner ▾]                   | Groups all selected under one partner                        |
| See partner replies         | Multi-select → [See partner replies]                | Enables partner reply reading + updates invite page variant for all selected |
| Stop seeing partner replies | Multi-select → [Stop seeing replies]                | Turns off partner reply reading for all selected             |
| Disconnect                  | Multi-select → [Disconnect] (two-step confirmation) | Removes channels from ChannelOps; does not delete the channel on the platform |

Bulk disconnect requires typing the count of affected channels to confirm
(e.g., "disconnect 14 channels") — deliberate friction to prevent accidental removal.

---

### 21.5 Partners

| Setting                                    | Default                                              |
| ------------------------------------------ | ---------------------------------------------------- |
| Partner name                               | Operator defined                                     |
| Channels assigned to this partner          | Operator selects / auto-suggested from shared domain |
| Notes / metadata                           | Empty                                                |
| Suppress all partner channels (one action) | Off                                                  |

---

### 21.6 Labels & Tags

| Setting                         | Default                                          |
| ------------------------------- | ------------------------------------------------ |
| Label name                      | Operator defined                                 |
| Label colour                    | Auto-assigned                                    |
| Channels tagged with this label | Operator applies or confirms auto-suggestion     |
| Auto-tagging on channel import  | On — operator reviews and confirms before saving |

---

### 21.7 Routing Rules

| Setting                                  | Default                                             | Notes                                    |
| ---------------------------------------- | --------------------------------------------------- | ---------------------------------------- |
| Alert destination                        | Slack ops channel (if connected)                    | Set via one-question setup at onboarding |
| Destination type                         | Slack / Teams / Linear / Jira / PagerDuty / webhook | One per rule, multiple rules supported   |
| Filter — which channel labels route here | All                                                 | Can narrow by label or partner           |
| Resolve trigger                          | Reaction / card button / issue close / webhook POST | Depends on destination type              |

---

### 21.8 Per Announcement

| Setting                      | Default                   | Notes                                                        |
| ---------------------------- | ------------------------- | ------------------------------------------------------------ |
| Title                        | Operator entered          | Used as email subject, reminder reference                    |
| Content                      | Operator written          | WYSIWYG; AI "Improve ✦" available                            |
| Target channels              | All production channels   | Filter by tag, partner, or manual selection                  |
| Send time                    | Now                       | Or: scheduled date + time; stored in UTC; displayed in operator's local timezone |
| Request acknowledgment       | Off                       | Enables ack tracking + auto follow-up                        |
| → Reminder interval          | 24 hours                  | How often to follow up with non-responders                   |
| → Deadline                   | None (required if ack on) | After this, reminders stop automatically                     |
| → Maximum follow-ups         | 3                         | Stops at cap even if deadline not reached                    |
| → "We need more time" button | On                        | Distinguishes in-progress from ignoring                      |
| Urgent flag                  | Off                       | Bypasses approval wait; notifies all Admins immediately      |
| Internal notes               | Empty                     | Team-only; never sent to partners                            |

---

### 21.9 Standalone Reminders

A reminder asks people to confirm they have done something. It repeats until they confirm, the deadline passes, or an
operator stops it. It is written and edited in the same editor as an announcement, with the same toolbar, live preview
and attachments.

| Setting           | Default          | Notes                                                                                           |
| ----------------- | ---------------- | ----------------------------------------------------------------------------------------------- |
| Title             | Operator written | Shown in the Reminders list                                                                     |
| Message content   | Operator written | Markdown. Formatted for each platform when it is sent, with no AI. Live preview for Slack, Telegram and Discord |
| Attachments       | None             | Up to 5 files, same upload and checks as announcements                                          |
| Remind every      | 24 hours         | Hours between reminders                                                                         |
| Stop reminding a person after | 10 reminders | A number, at most 100. Stops a person from being reminded for ever                |
| Deadline          | None             | Reminders stop at the deadline. Picked in a chosen time zone, kept in UTC, shown with its zone  |
| Time zone         | Last zone picked, else the browser's | Stored per reminder (`reminder_configs.time_zone`)                                              |
| Who gets it       | Operator selects | Audiences or channels, as for announcements. Only Slack, Telegram and Discord channels today; other platforms are listed as not supported for reminders yet |

Editing: an operator can edit a reminder that has not ended, including after it has started. Title, message,
attachments, interval, limit, deadline, time zone and recipients can change; the announcement a reminder came from
cannot. A change applies from the next reminder and saving sends nothing. A recipient added later starts at zero
reminders; a recipient removed stops being reminded and one who has already confirmed stays in the history. Raising the
limit, extending the deadline or choosing a person again restarts one who had stopped. An ended reminder is read-only.
`PATCH /api/reminders/:id` needs the Space Operator role or higher.

Not part of a reminder: campaigns, approval, link tracking, asking for confirmation, scheduling for later and AI Write.

---

### 21.10 Health Monitoring (Per Partner)

| Setting                            | Default                           | Notes                                                      |
| ---------------------------------- | --------------------------------- | ---------------------------------------------------------- |
| Monitor type                       | Auto-detected                     | Statuspage.io, Atlassian, custom JSON, or Partner Check-in |
| Status page URL                    | Auto-detected from partner domain | Operator can override                                      |
| Custom JSON endpoint               | None                              | Field name + expected healthy value                        |
| Check interval                     | 5 minutes                         | Minimum 1 minute                                           |
| Alert destination                  | Follows org routing rules         | Can override per partner                                   |
| Partner Check-in (no URL required) | Off                               | Weekly Yes/No message; no technical setup                  |

---

### 21.11 Suppression List

| Setting                                           | Notes                                                        |
| ------------------------------------------------- | ------------------------------------------------------------ |
| Add email address (per platform or all platforms) | Suppressed recipients never receive 1:1 sends; group messages still go to the group |
| Add phone number                                  |                                                              |
| Add Telegram username                             |                                                              |
| Partner-level suppress                            | One action blocks all channels under that partner            |
| Reason                                            | `unsubscribe` / `bounce` / `manual` / `stop` — recorded for audit |

---

### 21.12 Notifications

| Event                                            | Default                  | Who configures |
| ------------------------------------------------ | ------------------------ | -------------- |
| Send succeeded (all channels)                    | Off (opt-in)             | Per user       |
| Send failed on any channel                       | On                       | Per user       |
| WhatsApp session template used                   | On (in delivery summary) | Org-level      |
| WhatsApp Meta verification approved              | On                       | Owner          |
| SMS carrier approval complete                    | On                       | Owner          |
| Email hard bounce detected                       | On                       | Per user       |
| Channel disconnected / token expired             | On                       | Owner + Admin  |
| Health monitor alert                             | On                       | Owner + Admin  |
| Approval pending                                 | On                       | Admin          |
| Approval approved / rejected                     | On                       | Operator       |
| Acknowledgment deadline approaching (24h before) | On                       | Operator       |
| Acknowledgment deadline passed — summary         | On                       | Operator       |
| Channel quota at 80%                             | On                       | Owner          |
| Trial expiring in 3 days                         | On                       | Owner          |
| Slack ops channel for failures (opt-in)          | Off                      | Owner/Admin    |

---

### 21.13 Billing & Account

| Setting                       | Who   |
| ----------------------------- | ----- |
| Plan (seats)                  | Owner |
| Monthly vs annual billing     | Owner |
| Payment method                | Owner |
| Branded Reach Add-on          | Owner |
| Cancel subscription           | Owner |
| Export all data (ZIP of CSVs) | Owner |
| Delete organisation           | Owner |

---

### 21.14 Per-User Preferences

| Setting                              | Default               |
| ------------------------------------ | --------------------- |
| Notification preferences (personal)  | Org defaults          |
| Timezone display (for scheduling UI) | Detected from browser |

---

### 21.14a AI & MCP Settings

All AI features are available to every customer. Limits are credits and seats, set by the internal super admin (§44) without code changes.

| Setting                                | Default            | Avail                   | Who                             |
| -------------------------------------- | ------------------ | ----------------------- | ------------------------------- |
| Conversational interface               | On                 | ✓                       | All members                     |
| Create MCP API key                     | —                  | ✓                       | Owner/Org Admin                 |
| Scope API key to specific Space        | Org-wide           | ✓                       | Owner/Org Admin                 |
| Revoke API key                         | —                  | ✓                       | Owner/Org Admin                 |
| Create AI agent trigger rule           | —                  | ✓                       | Space Admin                     |
| Agent trigger: source                  | —                  | ✓                       | Space Admin                     |
| Agent trigger: severity / label filter | All                | ✓                       | Space Admin                     |
| Agent trigger: prompt template         | Default            | ✓                       | Space Admin                     |
| Agent trigger: target channels         | All Space channels | ✓                       | Space Admin                     |
| Agent trigger: test-fire (manual)      | —                  | ✓                       | Space Admin                     |
| Agent trigger: auto-approve drafts     | Off                | ✓                       | Space Admin (with confirmation) |
| Agent trigger: approver                | Space Admins       | ✓                       | Space Admin                     |
| BYOK — use own Anthropic API key | Off                | ✓                       | Owner                           |
| EU data residency for AI calls (not built yet) | Off                | ✓                       | Owner                           |

---

### 21.15 What Is Not Configurable (By Design)

Some things are intentionally fixed to prevent misconfiguration:

| Fixed behaviour                                              | Reason                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------ |
| `[Org Name]` prefix on SMS messages                          | Carrier anti-spam requirement; removing it causes delivery failure |
| Unsubscribe link in every email                              | Legal requirement (CAN-SPAM, GDPR, CASL)                     |
| Test sends always go to sandbox only                         | Safety gate — cannot accidentally reach production during testing |
| Suppressed recipients stay suppressed even if re-added to a list | Legal requirement; once someone opts out, re-adding is a violation |
| Telegram/WhatsApp webhook ack responses are signature-validated | Security — cannot disable signature check on inbound webhooks |
| Announcement approval, once submitted, cannot be self-approved | Separation of duties — the submitter cannot approve their own message |

---

## 22. Open Questions

1. **Name:** `ChannelOps`, `Relay`, `Dispatch`, `Cascade`, `Herald`? Decision required before domain/bot registration.
2. **Go-to-market wedge:** Specific high-pain vertical (developer tools, fintech, blockchain) or generic from day one?
3. **Who builds it:** New venture, or part of an existing product?
4. **WhatsApp BSP:** Twilio as default, or offer Vonage/MessageBird as alternatives?
5. **WhatsApp templates:** Pre-submit 5 generic templates on account approval, or let customers define their own templates from day one?
6. **SMS pricing:** Twilio pass-through at cost, or absorb and bundle?
7. **Line/Viber:** Phase 2 or Phase 3? Depends on early customer geography.
8. **Managed bot provisioning (Telegram):** ChannelOps service accounts, or partner with a Telegram-certified provider?
9. **Teams external channels:** Document the limitation clearly and push customers to alternatives, or invest in building the guest-invite flow?
10. **Approval workflow:** On by default for new Spaces, or always opt-in?
11. **Partner entity:** Auto-detect and suggest grouping, or always manual?
12. **In-app support:** Intercom from day 1, or email-only?
13. **MFA:** Required for all users or owner-enforced per org?
14. **Space limit enforcement:** There is no Space limit (ADR 0020), so this question is closed.
15. **AI Agent gate:** Closed: agent triggers are open to every customer (ADR 0029).
16. **Conversational interface LLM:** Claude claude-sonnet-4-6 for all queries (current spec) — or use a cheaper model (Haiku) for simple queries, Sonnet only for complex intent? Affects cost and latency.
17. **Agent auto-approve safety:** Current spec requires typing "I understand" to enable. Should this require a second approval from Owner level (not just Space Admin) given the risk of autonomous partner sends?
18. **MCP server hosting:** Separate subdomain (mcp.channelops.io) or same origin with a `/mcp/v1/` path prefix? Affects SSL cert management and CORS.
19. **SCIM group mapping:** Should SCIM group → Space mapping be configurable via the UI or require a support ticket? Self-serve is faster to activate but complex to validate.
20. **Admin panel availability SLA:** The admin panel is an internal tool but support teams depend on it. What's the uptime commitment? Should it be on the same infra as the customer product or separate?
21. **Admin panel impersonation notice:** Should customers be notified in real-time when a support agent impersonates their account, or only on request (current spec)? Real-time is more transparent but may alarm customers unnecessarily.
22. **Feature flag granularity:** The current spec has global flags and per-org overrides. Is there a need for per-Space feature flags (e.g., enable agent triggers in one Space of an org but not another)?
23. **Dual-approval scope:** Current spec requires dual approval for org deletion, and overage waives >$500. Is this the right set? Should all per-org override creations require dual approval regardless of value?
24. **Agent trigger rule count:** Closed: there is no per-plan rule limit (ADR 0029).
25. **incident.io vs PagerDuty priority:** Both are incident management. For customers who use both, should ChannelOps deduplicate if both fire on the same incident? Deduplication requires correlating incident IDs across sources.
26. **Mobile app:** Native mobile (iOS/Android) for on-the-go approvals, or mobile-responsive web only?
27. **Multi-org / agency accounts:** Agencies managing communications for multiple clients today must create separate accounts and log in/out. Should we offer an "agency account" type — one login, org switcher, consolidated billing? Or is this a separate product decision?
28. **Designated contact per partner:** Should the "designated contact" for ack enforcement be a CRM field (name/email/phone), or do we ask the operator to tag a specific channel member? CRM integration means it's automatable.
29. **Multi-language AI translation:** Should the AI draft translations in Phase 2 or Phase 3? Scope: Line/Viber markets (Japanese, Thai, Tagalog, Vietnamese). The variant system already supports per-language payloads — this is primarily a product decision about when to expose it.

---

## 23. Analytics & Reporting

ChannelOps generates a significant operational record: every send, every acknowledgment,
every alert, every partner response. This section defines what operators can see,
analyse, and export from that record.

### 23.1 Overview — Who Needs What

| Audience   | What they need                                               |
| ---------- | ------------------------------------------------------------ |
| Operator   | Did this announcement reach everyone? Who confirmed? What failed? |
| Team lead  | How is our partner communication performing over time? Any recurring failures? |
| Management | Are partners actually engaging? Which partners are responsive vs consistently non-compliant? |
| Compliance | Full audit trail of what was sent, to whom, and when.        |

Reports are available to every customer, alongside the per-announcement delivery logs.

---

### 23.2 Delivery Performance Dashboard

```
Analytics → Delivery Performance
─────────────────────────────────────────────────────────────────
Period: [Last 30 days ▾]   Platform: [All ▾]   Partner: [All ▾]

  Announcements sent:       47
  Channels reached:         22 of 23  (1 disconnected on 3 sends)
  Delivery success rate:    96.2%
  Average delivery time:    2m 14s (all channels within 5 min)

  By platform:
  Slack       ████████████████████  100%   (12 channels, 47 sends)
  Telegram    ████████████████████  100%   (4 groups, 47 sends)
  WhatsApp    ███████████████░░░░░   78%   (3 groups; 22% used template)
  Email       ████████████████████  100%   (2 lists, 47 sends)
  SMS         ██████████████████░░   91%   (1 list; 2 hard bounces)

  Failed sends:  3   [View details →]
  Retried:       2   [Retry history →]
  Permanent:     1   [Review →]
─────────────────────────────────────────────────────────────────
```

**Delivery time percentiles:**

How long between "operator clicks Send" and "last channel receives the message."
Useful for SLA tracking on time-sensitive announcements.

```
  p50 (median):  1m 08s
  p90:           3m 42s
  p99:           6m 11s    (WhatsApp template fallback adds ~2 min)
```

---

### 23.3 Acknowledgment & Engagement Reports

```
Analytics → Acknowledgment Rates
─────────────────────────────────────────────────────────────────
Period: [Last 90 days ▾]

  Announcements with ack enabled:   18
  Partners tracked:                  22
  Overall ack rate:                  83.2%   (18.4 of 22 per announcement)

  Average time to acknowledge:       6h 14m  (from send to first confirm)
  Confirmed within 24h:              71%
  Confirmed after reminder:          24%
  Never confirmed:                    5%  (9 partner-announcement pairs)

  By partner:
  ──────────────────────────────────────────────────────────────
  TechPartners Ltd    22/22  100%  avg response: 2h 11m    ✓ Very responsive
  FastCo              20/22   91%  avg response: 18h 02m   ✓ Good
  GlobalCo            14/22   64%  avg response: 31h 44m   ⚠ Slow to respond
  PartnerX             8/22   36%  avg response: —          ✗ Often non-compliant
  ──────────────────────────────────────────────────────────────

  [Export partner responsiveness report →]   [Export full ack history CSV →]
```

**Partner responsiveness trend (12-month view):**

For each partner, a sparkline showing their ack rate per month. Useful for
noticing gradual disengagement before it becomes a relationship problem.

```
PartnerX:   ████ ████ ████ ███ ██ █▌ █ ░ ░ ░   ← declining engagement
FastCo:     ████ ████ ████ ████ ████ ████████   ← consistently good
```

A partner whose ack rate drops below 50% in two consecutive months triggers
a "partner engagement alert" to the operator:

```
ℹ PartnerX has confirmed fewer than 50% of announcements in the last 2 months.
  You may want to reach out directly to ensure they are receiving your messages.
  [View history →]   [Send manual check-in →]
```

---

### 23.4 Platform Performance Comparison

```
Analytics → Platform Comparison
─────────────────────────────────────────────────────────────────
Which platforms perform best for delivery and engagement?

Platform     Delivery%   Ack rate   Avg response   Issues
──────────────────────────────────────────────────────────────────
Slack         100%        88%       4h 12m         0 failures
Telegram      100%        91%       1h 44m         0 failures
WhatsApp       78%        76%       8h 02m         22% template fallback
Email          97%        61%       22h 30m        3 hard bounces
SMS            91%        55%       12h 45m        2 opt-outs
──────────────────────────────────────────────────────────────────
```

Telegram consistently outperforms other platforms on response time — partly
because button taps are low-friction on mobile. This data helps operators
decide which platforms to prioritise when adding new partner channels.

**Platform effectiveness score (per channel, not just per platform):**

Each registered channel gets an effectiveness score computed from delivery rate,
ack rate (if enabled), and last-active date. Shown on the channel list and in
Analytics → Platform Comparison so operators can see which specific channels are
underperforming, not just which platforms are:

```
Channel effectiveness:

  #ops-alerts (Slack)      ●●●●●  Excellent  100% delivery, 87% ack, 2h avg response
  Operations TG Group              ●●●●○  Good       100% delivery, 71% ack, 4h avg response
  Partner WhatsApp (Global)        ●●●○○  Fair        78% delivery, 58% ack — 22% template fallback
  APAC Partners Email              ●●○○○  Low         91% delivery, 34% ack — last ack 41d ago
  ⚠ Southeast Asia Telegram        ●○○○○  Inactive    Last message 94 days ago
```

Channels with score ≤ 2 bullets show an inline recommendation:
"Delivery OK but no acks in 41 days — is this channel still the right contact?"

**Monitoring nudge for unmonitored channels:**

On the Analytics overview page, any channels that are connected but not configured
for monitoring show a nudge with quantified value:

```
  You're not monitoring 4 channels.
  Last month, monitoring caught 23 messages across your monitored channels
  — including 3 urgent issues automatically escalated before operators noticed.

  Enable monitoring for:
    FastCo Slack       [Enable →]
    EMEA Partners TG   [Enable →]
    + 2 more           [Review all →]
```

This is shown once per 30 days, dismissible. It quantifies what the operator is
missing (not just "turn on this feature") and links directly to enabling monitoring
per channel without a page change.

---

### 23.5 Link Click Tracking Reports

For announcements with link tracking enabled (§8.8):

```
Analytics → Link Clicks
─────────────────────────────────────────────────────────────────
Announcements with link tracking:   12
Total link clicks tracked:          341

Top links by partner reach:
  docs.acmecorp.com/sdk-v4          19 of 22 partners clicked  (86%)
  status.acmecorp.com                8 of 22 partners clicked  (36%)
  docs.acmecorp.com/migration-guide  6 of 22 partners clicked  (27%)

Click-to-ack correlation:
  Partners who clicked at least one link:  ack rate  94%
  Partners who clicked no links:           ack rate  52%

→ Partners who engage with links are nearly 2× more likely to confirm.
  Consider a targeted follow-up to partners who received but did not click.
─────────────────────────────────────────────────────────────────
```

---

### 23.6 SLA Tracking

For customers with contractual or operational SLAs around partner communication,
ChannelOps can track whether communication timelines were met.

```
Analytics → SLA Tracker
─────────────────────────────────────────────────────────────────
SLA definition:
  "All partners must be notified within 30 minutes of an incident being declared"

  Incidents sent:              8
  Met SLA (≤ 30 min):          7   (87.5%)
  Breached SLA:                1   [View →]
    "Payment gateway outage — 14 Sep"
    Sent: 14 Sep 09:47  ·  SLA deadline: 09:30  ·  Breached by 17 min

SLA configurations:
  [Notification SLA: 30 min for "incident" tagged announcements]  ✏ Edit
  [Ack SLA: 4h for "action required" announcements]               ✏ Edit

[Export SLA report →]   [Schedule monthly SLA email →]
─────────────────────────────────────────────────────────────────
```

SLA tracking is defined by the customer — ChannelOps measures against it.
A scheduled monthly PDF report can be emailed to a defined recipient list.

---

### 23.7 Scheduled Reports

```
Analytics → Scheduled Reports

  [+ Create scheduled report]

  Weekly partner activity summary
    Recipients: sarah@acmecorp.com, james@acmecorp.com
    Frequency: Every Monday 09:00 London time
    Covers: Announcements sent, ack rate, any failed sends
    [Edit]  [Pause]  [Delete]

  Monthly acknowledgment compliance report
    Recipients: compliance@acmecorp.com
    Frequency: 1st of each month
    Covers: Full ack history, non-compliant partners, escalations
    Format: PDF + CSV attachment
    [Edit]  [Pause]  [Delete]
```

Reports are generated as PDF (formatted) + CSV (raw data) on schedule and emailed.
No ChannelOps login required for the recipient — the report is in the email body
and as an attachment.

**First-month activity digest (automated, sent at day 30):**

Every new account receives an automated digest email 30 days after signup. This is
distinct from scheduled reports — it is triggered once, automatically, and is
designed to show value and prompt expansion.

```
Subject: Your first month with ChannelOps — here's what you accomplished

  Hi Sarah,

  It's been 30 days since Acme Corp started using ChannelOps. Here's a summary:

  ✓ 12 announcements sent to 28 channels across 3 platforms
  ✓ 847 partner notifications delivered (99.3% delivery rate)
  ✓ 91% average acknowledgment rate — 3 partners never responded
  ✓ 3 urgent issues surfaced by monitoring before your team noticed

  Top-performing channel: Operations Telegram (100% ack, 1h avg response)
  Needs attention: EMEA Email (61% ack, 3 hard bounces)

  Your 3 non-responding partners: [View →]

  — The ChannelOps team
```

The digest:
- Always sent (cannot be opted out during trial — it is a product milestone, not marketing)
- Pulls from delivery_log, announcement_acknowledgments, monitoring data
- "Needs attention" section only appears if delivery rate on any platform < 90% or ack rate < 70%
- After day 30, reverts to the standard scheduled reports system for ongoing digests

---

### 23.8 DB Schema Additions — Analytics

Analytics queries are run against the existing tables (delivery_log,
announcement_acknowledgments, link_click_events, etc.) with materialized views
for performance. No separate analytics database in v1.

```sql
-- Link click events (appended to when a tracked link is clicked)
CREATE TABLE link_click_events (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id),
  announcement_id UUID NOT NULL REFERENCES announcements(id),
  partner_id      UUID REFERENCES partners(id),
  target_id       UUID REFERENCES targets(id),
  url             TEXT NOT NULL,    -- the original URL (before tracking wrapping)
  short_code      TEXT NOT NULL,    -- the tracking short code
  clicked_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- SLA definitions
CREATE TABLE sla_configs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id),
  name        TEXT NOT NULL,        -- "Incident notification SLA"
  applies_to  TEXT NOT NULL,        -- 'all' | announcement tag label name
  metric      TEXT NOT NULL,        -- 'notification_time' | 'ack_time'
  threshold_minutes INT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Materialized view for partner responsiveness (refreshed hourly)
CREATE MATERIALIZED VIEW partner_ack_stats AS
  SELECT
    org_id,
    partner_id,
    COUNT(DISTINCT config_id)              AS announcements_tracked,
    COUNT(*) FILTER (WHERE status = 'confirmed') AS confirmed_count,
    ROUND(AVG(EXTRACT(EPOCH FROM (ack_at - created_at))/3600), 1) AS avg_response_hours
  FROM announcement_acknowledgments
  WHERE status IN ('confirmed', 'pending', 'needs_extension', 'removed')
  GROUP BY org_id, partner_id;
```

---

## 24. Compliance & Security Posture

ChannelOps transmits partner communications, processes message content, and stores
delivery and acknowledgment records. Customers in regulated industries
(fintech, healthcare, legal, government) ask about security posture before signing.
This section defines what ChannelOps commits to and on what timeline.

### 24.1 Data Handling

| Category              | Commitment                                                   |
| --------------------- | ------------------------------------------------------------ |
| Data residency        | All production data stored in AWS us-east-1 (default). EU data residency (eu-west-1) is not built yet; planned for every customer |
| Data isolation        | Every query on a tenant table is filtered by the organisation in the application layer (ADR 0017, ADR 0024); database row-level security is a second lock when `TENANT_RLS=on` (ADR 0025) |
| Encryption at rest    | AES-256 via AWS RDS encrypted storage                        |
| Encryption in transit | TLS 1.2 minimum; TLS 1.3 preferred                           |
| Secrets storage       | AWS Secrets Manager — tokens and API keys never stored in the application database |
| Backup                | Daily full backups; point-in-time recovery to 5 minutes. Retained 30 days |
| Data deletion         | Org deletion purges all data within 24 hours, including secrets. Confirmed by email |
| AI data usage         | Message content sent to Anthropic Claude API for formatting and classification. Anthropic's Zero Data Retention (ZDR) agreement is in effect — content is not used to train models |
| BYOK                  | Not built yet; planned for every customer. Customers would supply their own Anthropic API key; message content would flow through their key and be governed by their agreement with Anthropic |

---

### 24.2 Authentication & Access Control

| Control                | Detail                                                       |
| ---------------------- | ------------------------------------------------------------ |
| MFA                    | TOTP-based MFA available for all users. MFA enforcement for all org members is an organisation setting: a password member is blocked until they set it up |
| Session management     | JWT tokens. Short-lived (1h) with refresh. Revoked on password change or suspicious activity |
| Brute force protection | Rate limiting on auth endpoints; account lockout after 10 failed attempts |
| SSO                    | SAML 2.0 (Okta, Entra, Google Workspace and others), for every customer. Replies must answer a sign-in ChannelOps started, are accepted once, and must be signed by a certificate saved from the provider's metadata |
| IP allowlisting        | API access can be restricted to specified IP ranges. Not built yet; planned for every customer |
| API key management     | API keys can be scoped to read-only or write; per-key rate limits; revocable |

---

### 24.3 Compliance Roadmap

| Framework         | Status                                                       | Target                       |
| ----------------- | ------------------------------------------------------------ | ---------------------------- |
| SOC 2 Type I      | Phase 3                                                      | 12 months from GA            |
| SOC 2 Type II     | Phase 4                                                      | 24 months from GA            |
| GDPR (EU)         | DPA available at launch                                      | Available on request         |
| CCPA (California) | Covered under GDPR-equivalent controls                       | Available on request         |
| CASL (Canada)     | Covered by email unsubscribe + consent mechanisms            | In product                   |
| CAN-SPAM          | Covered by email unsubscribe + org name enforcement          | In product                   |
| HIPAA             | Not in scope for v1. Evaluation on request                   | Phase 4 (if customer demand) |
| ISO 27001         | Phase 4                                                      | 36 months from GA            |
| PCI DSS           | Not applicable — ChannelOps does not process payment card data | —                            |

**GDPR Data Processing Agreement (DPA):**

Available as a signed PDF on request for any paid customer. The DPA covers:
- ChannelOps as a Data Processor; customer as Data Controller
- Processing purposes limited to: message delivery, classification, and ack tracking
- Data subject access requests: customer is responsible for responding; ChannelOps
  provides export tooling to support this
- Right to erasure: org deletion purges all data as described in §24.1
- Sub-processors disclosed: AWS, Anthropic, SendGrid/SES, Twilio, Stripe

---

### 24.4 Penetration Testing

External penetration tests are conducted annually against the production
environment. Reports are available to customers under NDA.

Pre-launch penetration test covers:
- Authentication and session management
- API authorization (tenant isolation, RBAC enforcement)
- Webhook signature validation (inbound events from Slack, Telegram, WhatsApp, etc.)
- SQL injection / XSS via message content
- Rate limiting and abuse prevention

Bug bounty program (Phase 4): responsible disclosure policy published at
`channelops.io/security`. Critical vulnerabilities acknowledged within 24h.

---

### 24.5 Audit Log

Every action that changes data or sends a message is recorded in the audit log.

```
Audit Log — last 30 days
────────────────────────────────────────────────────────────────
2024-11-12 14:31  Sarah Chen   sent_announcement     SDK v4 Upgrade  →  22 channels
2024-11-12 14:05  Sarah Chen   approved_announcement SDK v4 Upgrade
2024-11-12 13:58  James Park   rejected_announcement SDK v4 Upgrade  reason: update legal text
2024-11-12 09:14  Sarah Chen   submitted_announcement SDK v4 Upgrade
2024-11-11 16:30  Admin        added_channel         #tech-updates (Slack) → FastCo
2024-11-11 11:22  Sarah Chen   suppressed_partner    PartnerX  (manual)
────────────────────────────────────────────────────────────────
Filter:  [All actions ▾]  [User ▾]  [Date range ▾]

[Export CSV →]   [Export PDF →]
```

| Logged action                             | Every customer |
| ----------------------------------------- | -------------- |
| Send / schedule / cancel announcement     | ✓              |
| Approve / reject announcement             | ✓              |
| Channel connect / disconnect              | ✓              |
| Partner create / suppress / delete        | ✓              |
| Team member invite / role change / remove | ✓              |
| Approval override (Owner bypass)          | ✓              |
| Settings change                           | ✓              |
| Audit log export                          | ✓              |
| Audit log retention                       | 2 years        |
| SIEM export (webhook or S3)               | Not built yet; planned for every customer |

SIEM export (not built yet) would stream audit events in real-time to the customer's
own security tooling (Splunk, Datadog, Elastic, or any S3-compatible destination).

---

### 24.6 Security Questionnaire Readiness

Larger deals commonly require a vendor security questionnaire. The answers to
the most common questions are:

| Question                                       | Answer                                                       |
| ---------------------------------------------- | ------------------------------------------------------------ |
| Where is data stored?                          | AWS us-east-1 (default); eu-west-1 not built yet             |
| Is data encrypted at rest?                     | Yes — AES-256 (AWS RDS)                                      |
| Is data encrypted in transit?                  | Yes — TLS 1.2+                                               |
| Do you have SOC 2?                             | Phase 3 (12 months). Type I letter available post-Phase 3    |
| Do you have a DPA?                             | Yes — available on request for any paid customer             |
| Do you use sub-processors?                     | Yes — AWS, Anthropic, SendGrid, Twilio, Stripe (full list in DPA) |
| Is message content used for AI training?       | No — Anthropic ZDR agreement in effect                       |
| Can we use our own AI key?                     | Not yet — BYOK is not built; planned for every customer      |
| Do you perform pen testing?                    | Annual. Reports available under NDA                          |
| What is your SLA for critical security issues? | Acknowledged within 24h; fix timeline based on severity      |
| Do you support SSO?                            | Yes — SAML / Okta / Azure AD on every plan                   |
| Do you support MFA?                            | Yes — TOTP for all users; enforcement is an organisation setting for password sign-ins |
| Do you have an audit log?                      | Yes — all actions logged; retained 2 years                        |

---

## 25. Outbound Webhooks — Events to Your Own Systems

ChannelOps can push event data to an operator's own systems in real-time — alerting
downstream tools when something significant happens, without the operator having to
poll our API.

### 25.1 What This Is

Every significant event in ChannelOps can be forwarded to a customer-configured
HTTPS endpoint as a JSON POST. Typical use cases:

- Trigger a Zapier workflow when a partner confirms an announcement
- Update a CRM record when a partner fails to acknowledge by the deadline
- Feed delivery success / failure data into a BI tool
- Trigger a PagerDuty incident when an endpoint monitor alerts
- Notify a custom webhook when a partner question is routed from a monitored channel

---

### 25.2 Event Catalog

| Event                      | Payload includes                                             |
| -------------------------- | ------------------------------------------------------------ |
| `announcement.sent`        | announcement_id, channel list, status per channel, send_at   |
| `announcement.failed`      | announcement_id, failed channels, error codes                |
| `announcement.approved`    | announcement_id, approved_by, approved_at                    |
| `announcement.rejected`    | announcement_id, rejected_by, rejection_note                 |
| `ack.confirmed`            | announcement_id, partner_id, target_id, ack_at, ack_method   |
| `ack.deadline_passed`      | announcement_id, confirmed_count, pending_count, partner list |
| `ack.escalated`            | announcement_id, partner_id, escalation_action               |
| `reminder.sent`            | reminder_id, target_id, sent_at                              |
| `reminder.deadline_passed` | reminder_id, confirmed_count, pending_count                  |
| `monitor.alert`            | monitor_id, partner_id, check_name, value, message, fired_at |
| `monitor.recovery`         | monitor_id, partner_id, recovered_at, downtime_minutes       |
| `conversation.routed`      | conversation_id, partner_id, classification, destination     |
| `conversation.resolved`    | conversation_id, partner_id, resolved_by, resolved_at        |
| `channel.disconnected`     | target_id, partner_id, platform, disconnected_at             |
| `partner.suppressed`       | partner_id, suppressed_by, reason                            |

---

### 25.3 Webhook Configuration

```
Settings → Outbound Webhooks → [+ Add webhook]

  ── Endpoint ──────────────────────────────────────────────────────
  Name       [CRM sync — partner acks                           ]
  URL        [https://hooks.acmecorp.com/channelops-events       ]
  Method     POST  (always — webhooks are always POST)

  ── Events ────────────────────────────────────────────────────────
  Subscribe to:
  [✓] ack.confirmed
  [✓] ack.deadline_passed
  [ ] announcement.sent
  [ ] monitor.alert
  ... (full event list with checkboxes)

  ── Security ──────────────────────────────────────────────────────
  Signing secret:  [Generate secret]
  Every request includes:  X-ChannelOps-Signature: sha256=<hmac>
  Verify this signature in your server before processing the payload.

  ── Advanced ──────────────────────────────────────────────────────
  Retry on failure:  [✓] Up to 3 retries (10 min / 1 hr / 6 hr)
  Timeout:           [10 seconds ▾]

  [Test endpoint →]   [Save]
```

**Testing the endpoint:**

"Test endpoint" sends a synthetic `ping` event immediately. The endpoint can
verify it receives and parses the payload correctly before any real events are
configured. Test events are labelled `"event": "webhook.test"` so they can be
distinguished from real events.

---

### 25.4 Signature Verification

Every outbound webhook POST includes a HMAC-SHA256 signature:

```
X-ChannelOps-Signature: sha256=a1b2c3...
X-ChannelOps-Timestamp: 1700000000
```

Verification (Node.js example):

```javascript
const crypto = require('crypto');

function verifyWebhook(body, signature, timestamp, secret) {
  const payload = `${timestamp}.${JSON.stringify(body)}`;
  const expected = 'sha256=' + crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(signature), Buffer.from(expected)
  );
}
```

Requests older than 5 minutes (`X-ChannelOps-Timestamp` more than 300 seconds
in the past) should be rejected regardless of signature — this prevents replay
attacks.

---

### 25.5 Retry & Delivery Guarantees

ChannelOps provides at-least-once delivery. If the endpoint returns a non-2xx
status or times out:

```
Attempt 1: immediate
Attempt 2: 10 minutes after failure
Attempt 3: 1 hour after failure
Attempt 4: 6 hours after failure
— permanent failure: event marked as failed, operator notified —
```

**Webhook delivery log:**

```
Settings → Outbound Webhooks → CRM sync → Delivery log

  ack.confirmed   partner: FastCo    2024-11-12 14:31   ✓ 200 OK   47ms
  ack.confirmed   partner: Acme Corp 2024-11-12 14:29   ✓ 200 OK   53ms
  ack.confirmed   partner: GlobalCo  2024-11-12 09:14   ✗ 502      [Retry →]
                                                         Retry 1 in 7 min
```

Events that permanently fail are kept in the log for 30 days.
A "Resend" button replays any event from the log.

---

### 25.6 DB Schema

```sql
CREATE TABLE outbound_webhooks (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id),
  name        TEXT NOT NULL,
  url         TEXT NOT NULL,
  secret      TEXT NOT NULL,   -- stored encrypted in Secrets Manager
  events      TEXT[] NOT NULL, -- e.g. ['ack.confirmed', 'monitor.alert']
  enabled     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE outbound_webhook_deliveries (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id  UUID NOT NULL REFERENCES outbound_webhooks(id),
  event_type  TEXT NOT NULL,
  payload     JSONB NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending',
  -- 'pending' | 'delivered' | 'failed' | 'permanent_failure'
  attempt_count INT NOT NULL DEFAULT 0,
  last_attempt_at TIMESTAMPTZ,
  response_status INT,
  response_ms INT,
  error       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

## 26. Global Search

As an organisation grows to 250 channels, 50 partners, and hundreds of
announcements, finding anything specific becomes a problem. Global search
provides a single query interface across all of ChannelOps' data.

### 26.1 What Can Be Searched

```
⌘K  —  Search everything

  Search: [sdk v4                         ]

  ─ Announcements ─────────────────────────────────────────────
  SDK v4 Upgrade Notice          sent 12 Nov · 22 channels    [→]
  SDK v4 Upgrade — Draft         draft  8 Nov                 [→]

  ─ Partners ──────────────────────────────────────────────────
  FastCo                         2 channels · last send 12 Nov [→]

  ─ Delivery log ──────────────────────────────────────────────
  "SDK v4 Upgrade" → FastCo Slack  ✓ delivered 12 Nov 09:14   [→]

  ─ Ops conversations ─────────────────────────────────────────
  BlockPartners: "getting 0x4A2 after sdk upgrade"  12 Nov     [→]
```

**Searchable content:**

| Index              | What's searched                                         |
| ------------------ | ------------------------------------------------------- |
| Announcements      | Title, source content, variant content                  |
| Partners           | Partner name, notes, metadata                           |
| Channels           | Channel name, tags, platform                            |
| Delivery log       | Channel name, status, error messages                    |
| Ops conversations  | Partner question content, reply content, internal notes |
| Reminders          | Reminder message content                                |
| Audit log (Admin+) | Action descriptions, user names                         |

---

### 26.2 Search UI

Global search opens with `⌘K` (Mac) or `Ctrl+K` (Windows/Linux) from anywhere
in the app. Also accessible via the search icon in the top nav.

```
┌─ Search ─────────────────────────────────────────────────────────────┐
│  sdk upgrade                                                          │
│  ─────────────────────────────────────────────────────────────────── │
│  Recent searches:  sdk v4 · fastco · maintenance                      │
│                                                                       │
│  ─ Announcements (2) ─────────────────────────────────────────────── │
│  SDK v4 Upgrade Notice            sent 12 Nov 2024     [View →]       │
│  SDK v3.2 Upgrade — Required      sent 3 Oct 2024      [View →]       │
│                                                                       │
│  ─ Conversations (1) ─────────────────────────────────────────────── │
│  BlockPartners: "error after sdk upgrade"  [Open →]                  │
│                                                                       │
│  ─ Partners (0) ──────────────────────────────────────────────────── │
│  No partners match "sdk upgrade"                                      │
│                                                                       │
│  [Search all results for "sdk upgrade" →]                            │
└───────────────────────────────────────────────────────────────────────┘
```

The palette is modal — `Esc` closes it without navigating away.
Keyboard-navigable: `↑` / `↓` to highlight, `Enter` to navigate, `Esc` to close.

**Full results page** (when "Search all results" is clicked) shows paginated
results with filters by type, date range, and status.

---

### 26.3 Implementation Notes

Search uses Postgres full-text search (`tsvector` + `tsquery`) with GIN indexes
on the content columns. No external search infrastructure in v1. For customers with very large content volumes (100,000+ announcements, millions of
delivery log rows), the full-text search can be backed by an Elasticsearch /
OpenSearch index maintained via CDC. This is a Phase 4 scaling option, not a
day-one requirement.

Per-tenant search isolation is enforced at the query layer — `WHERE org_id = $1`
is always present and the `org_id` is validated from the JWT, not a query parameter.

---

## 27. Campaigns — Coordinated Message Series

An announcement is a single event. A campaign is a coordinated series: launch
notice → reminder at T+3 days → deadline warning at T+7 → confirmation at T+8.
Without campaigns, operators track sequences in spreadsheets and manually remember
to schedule each message.

### 27.1 What a Campaign Is

A campaign is a named container for a series of announcements that tell a coherent
story over time. Each message in the series is a full announcement (with its own
variants, targeting, and ack config) but is linked to the campaign for reporting
and coordination.

**Creating a campaign:**

```
Announcements → [+ New campaign]

  Campaign name:     [SDK v4 Migration Rollout                        ]
  Description:       [Partner upgrade campaign — Q4 2024              ]
  Tags:              [sdk-v4] [partner-upgrade]

  [Create campaign →]
```

After creation, the campaign is an empty container. Operators add messages to it:

```
SDK v4 Migration Rollout
────────────────────────────────────────────────────────────────────
No messages yet.

  [+ Add message to this campaign →]   ← opens composer, pre-linked to campaign
  [+ Link existing announcement →]     ← attach a draft that already exists
────────────────────────────────────────────────────────────────────
```

### 27.2 Campaign Timeline View

```
SDK v4 Migration Rollout — Timeline
────────────────────────────────────────────────────────────────────
      Nov 12              Nov 15              Nov 19    Nov 21
        │                   │                   │          │
   ─────●───────────────────●───────────────────●──────────●──────
        │                   │                   │          │
    Initial               3-day              Deadline    Follow-up
    Notice               Reminder            Warning    (if needed)
    ✓ sent              ⏳ scheduled         📝 draft   📝 draft

────────────────────────────────────────────────────────────────────
Next scheduled send: "3-day Reminder"  ·  Fri 15 Nov 09:00 London
```

The timeline shows all campaign messages, their statuses (sent/scheduled/draft),
and their send dates on a visual axis. Operators can see the full shape of the
campaign at a glance and spot gaps or conflicts.

**Send conflict detection (campaign-level):**

```
⚠ Scheduling conflict detected

  "3-day Reminder" is scheduled for Fri 15 Nov at 09:00.
  "Deadline Warning" is scheduled for Mon 18 Nov at 09:00.

  TechPartners Ltd will receive 2 messages within 72 hours.
  Current send frequency for TechPartners: 4 this week (advisory: 5 max).

  [Schedule as planned]   [Adjust timing →]
```

This fires for any two campaign messages (or any two messages period) targeting
the same partner within the same time window. It is advisory, not a block.

### 27.3 Campaign Analytics

```
SDK v4 Migration Rollout — Summary
────────────────────────────────────────────────────────────────────
Duration: 12 Nov – 21 Nov  (10 days)

Messages:  4 total  ·  2 sent  ·  1 scheduled  ·  1 draft

  Overall ack rate:     91%   (20 of 22 partners confirmed via any message)
  Unconfirmed (2):      PartnerX · GlobalCo   [Send escalation →]

  Messages:
  Initial Notice       ✓ sent 12 Nov   22 of 22 delivered   18 acked (82%)
  3-day Reminder       ✓ sent 15 Nov   22 of 22 delivered    6 acked (27% new)
  Deadline Warning     ⏳ scheduled 18 Nov
  Follow-up            📝 draft

────────────────────────────────────────────────────────────────────
```

The campaign-level ack rate is partner-level (if a partner confirmed on any
message in the campaign, they count as confirmed — they don't need to confirm
every message in the series).

### 27.4 Campaign Templates

Frequently repeated campaign structures can be saved as templates — the skeleton
of messages with suggested timing offsets, not the content.

**Built-in campaign templates:**

```
  Upgrade Rollout (4 messages)
    Message 1: Initial notice        T+0
    Message 2: Reminder              T+3 days
    Message 3: Deadline warning      T-2 days before deadline
    Message 4: Confirmation / close  T+1 day after deadline

  Incident Response (3 messages)
    Message 1: Impact notice         T+0 (immediate)
    Message 2: In-progress update    T+1 hour
    Message 3: Resolution notice     when resolved

  Compliance Deadline (3 messages)
    Message 1: Action required       T+0
    Message 2: Reminder              T+7 days
    Message 3: Final notice          T-1 day before deadline
```

Selecting a campaign template opens the campaign with pre-created draft messages
at the suggested offsets relative to an anchor date the operator provides.

### 27.5 DB Schema

```sql
CREATE TABLE campaigns (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id),
  name        TEXT NOT NULL,
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'active',
  -- 'active' | 'completed' | 'archived'
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE announcements ADD COLUMN campaign_id UUID REFERENCES campaigns(id);
ALTER TABLE announcements ADD COLUMN campaign_order INT;
-- campaign_order: position in campaign timeline (1, 2, 3...)
```

### 27.6 What is built today

Campaigns keep a join table, `campaign_announcements`, and not `announcements.campaign_id` as 27.5 sketches. Timeline
(27.2), analytics beyond totals (27.3) and templates (27.4) are not built.

- **One campaign per announcement.** A unique index on `campaign_announcements.announcement_id` enforces it. Adding an
  announcement to a campaign moves it from any other. The campaign and the announcement must be in the same Space.
- **From the campaign.** "Add an announcement" lists drafts and sent announcements in the campaign's Space that are in no
  campaign (`GET /api/campaigns/:id/available-announcements`, one page at a time). New additions go to the end; the arrows
  reorder. Taking one out, or deleting the campaign, leaves the announcement as it was.
- **From the composer.** An optional "Campaign" choice lists the Space's draft and active campaigns. A draft saved with it is
  in that campaign (`campaignId` on `POST` and `PATCH /api/announcements`; `null` takes it out). The announcement page names
  its campaign and links to it.
- **Totals and status.** The campaign page counts draft, scheduled and sent announcements (`totals` on
  `GET /api/campaigns/:id`) and changes the campaign's status: draft, active, completed or archived.

---

## 28. Message Personalization — Message Fields

Every receiver is different. A message that says "Dear partner" to everyone is
weaker, and sometimes wrong, compared with one that uses the receiver's name, their
renewal date or their plan. The author decides what changes from receiver to receiver.
Nothing is fixed by the product: any name can be written anywhere in the title, the
body or the email subject.

### 28.1 Writing a field

A field is written `{{name}}`, or `{{name|fallback}}` to say what to use when a
receiver has no value. A name holds letters, digits and
underscores (up to 50). Case is ignored and spaces inside the braces are allowed. A
fallback is up to 200 characters and cannot contain `}`.

```
Hi {{first_name|there}},
Your plan renews on {{renewal_date|soon}}. {{offer}}
```

### 28.2 Where a field gets its value

The author chooses a source for each name used in a message. The choice is stored
with the announcement (`announcements.merge_fields`, one entry per name):

| Source             | The value is                                                      |
| ------------------ | ----------------------------------------------------------------- |
| Receiver's field   | what is saved for that receiver under a Space field of that name  |
| Receiver's name    | the receiver's name                                               |
| Written on message | one value (up to 1,000 characters) typed on this message, for all |
| Leave as written   | not filled: the text `{{name}}` stays as it is                    |

A name with no stored source is resolved as follows: the old built-in names
(`partner_name`, `org_name`, `sender_name`, `space_name`, `deadline`), then a saved
field of that name in the announcement's Space, otherwise it is left as written.

Saved fields are the Space's custom fields (Settings → Custom fields), filled on a
partner page or by CSV import: the email and phone number imports fill any column
whose heading matches a saved field (case ignored) and report the columns that match
nothing.

### 28.3 Checking before sending

The composer lists the fields a message uses, where each gets its value, how many of
the receivers have no value (and the first few by name), and what a few receivers
would see. The same rule runs for the check and for the send, so they cannot disagree.
A receiver with no value and no fallback gets an empty text, and the author is warned
before sending. A message is never blocked for a missing value.

### 28.4 When a field is filled

Fields are filled for each receiver after the message is rendered for its platform, on
both send paths (immediate and scheduled, and a retry), in the title, the body and the
email subject. Rendering happens once per platform, never per receiver. Values are
read once per send. Reminders and templates are not filled yet.

A value is one line of plain text up to 1,000 characters: new lines become spaces and
nothing is read as formatting. Slack and Telegram get `&`, `<` and `>` escaped, as the
platform needs. A fallback is treated the same way.

The AI formatter is told to keep each `{{field}}` as written.

### 28.5 Data

```sql
-- announcements.merge_fields (migration 0124)
ALTER TABLE announcements ADD COLUMN merge_fields jsonb NOT NULL DEFAULT '{}'::jsonb;
--   { "renewal_date": { "source": "receiver_field" },
--     "offer":        { "source": "message_value", "value": "10% off" } }
```

Saved fields and their values are `partner_field_definitions` (one set per Space) and
`partner_custom_fields`. The api reads them for the check (`GET
/api/announcements/:id/fields`); the worker reads them at send time.

---

## 29. Dynamic Partner Segments

> Segments group partners. Audiences group channels and are what a send or reminder targets: see §47.15.

> **What is built today (DEV-162).** A segment is a saved filter over a Space's partners. You open it to see how many
> partners match right now (the preview reads the saved segment). A segment sends nothing and is not a send target:
> announcements and reminders go to channels (Everyone, Audiences or Specific channels, §47.15). Sections 29.3 and 29.4
> describe intended behaviour that is **not built**; they are tracked as backlog #545 and #546.

Segments, like Partners, appear in the sidebar once the first channel is connected, and are
optional (section 7.0).

Tags are manually assigned and static. Dynamic segments are rule-based groups
that automatically include or exclude partners as their data changes.

### 29.1 What a Segment Is

A segment is a saved filter definition. Every time it is evaluated, it returns
the current set of partners who match the rules. There is no list to maintain —
the segment is always live.

```
Segments → [+ New segment]

  Segment name:   [Non-compliant partners — last 60 days         ]
  Description:    [Partners who have missed 2+ ack deadlines     ]

  ── Rules ─────────────────────────────────────────────────────────
  Match partners where:

  [✓] Acknowledgment rate in last 60 days  [< ▾]  [50 %]
  [+] Add rule

  Logic: [All rules must match (AND) ▾]

  Preview: 4 partners currently match
    PartnerX · GlobalCo · FastCo · NorthCo

  [Save segment]
```

### 29.2 Available Segment Rules

**Partner attributes:**

| Rule                 | Options                                   |
| -------------------- | ----------------------------------------- |
| Has tag              | equals / does not contain                 |
| Custom field value   | equals / not equals / contains / is empty |
| Partner created date | before / after / within last N days       |
| Partner timezone     | equals                                    |
| Partner suppressed   | yes / no                                  |

**Engagement data:**

| Rule                                           | Options                          |
| ---------------------------------------------- | -------------------------------- |
| Acknowledgment rate (last N days)              | < / > / = percentage             |
| Last acknowledged                              | before / after date              |
| Total announcements received (last N days)     | < / > / = count                  |
| Has confirmed all announcements in last N days | yes / no                         |
| Has any open (unresolved) ops conversation     | yes / no                         |
| Endpoint monitor status                        | healthy / unhealthy / no monitor |
| Link click rate (last N days)                  | < / > / = percentage             |

**Channel state:**

| Rule                         | Options                                                  |
| ---------------------------- | -------------------------------------------------------- |
| Has disconnected channel     | yes / no                                                 |
| Connected platforms          | includes / excludes (Slack / Telegram / WhatsApp / etc.) |
| Number of connected channels | < / > / =                                                |

### 29.3 Using Segments in Send Targeting

**Status: Not built** (backlog #545; sending to a segment needs its own decision record).

Segments appear alongside tags and partner names in the send targeting picker:

```
Send to:

  By tag:      [partners ×]
  By segment:  [Non-compliant — 60 days ×]  [+ add segment]
  By partner:  [Acme Corp ×]

  Matching (6):   PartnerX · GlobalCo · Acme Corp · ... 3 more

  Segment note: "Non-compliant — 60 days" is evaluated live at send time.
  4 partners currently match. This number may change before your scheduled send.
```

For scheduled sends, segments are evaluated at the scheduled send time — not when
the announcement is created. The operator is warned for time-sensitive campaigns
where the segment population might change.

### 29.4 Segment Alerts

**Status: Not built** (backlog #546: the join alert and the worker sweep exist but cannot be turned on from the app).

A segment can be configured to notify an operator when its membership changes:

```
Segments → "Non-compliant — 60 days" → [Alert settings]

  [✓] Notify when a new partner joins this segment
       Alert to: [#ops-alerts (Slack) ▾]
       Message: "{{partner.name}} has joined the non-compliant segment
                 (ack rate: {{ack_rate}}%)"

  [ ] Notify when a partner leaves this segment
```

This enables proactive outreach: the moment a partner's ack rate drops below
50%, the ops team is notified without manual checking.

### 29.5 DB Schema

```sql
CREATE TABLE partner_segments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      UUID NOT NULL REFERENCES orgs(id),
  name        TEXT NOT NULL,
  description TEXT,
  rules       JSONB NOT NULL,
  -- [{"field": "ack_rate_60d", "op": "<", "value": 50}, ...]
  logic       TEXT NOT NULL DEFAULT 'AND',  -- 'AND' | 'OR'
  alert_on_join    BOOLEAN NOT NULL DEFAULT FALSE,
  alert_destination JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Materialized membership (refreshed every 15 min or on-demand)
CREATE TABLE partner_segment_members (
  segment_id UUID NOT NULL REFERENCES partner_segments(id),
  partner_id UUID NOT NULL REFERENCES partners(id),
  joined_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (segment_id, partner_id)
);
```

---

## 30. Designated Contact Management

Every partner has multiple people on their side, but only one of them is the
accountable contact for confirmations and escalations. Without a designated
contact system, ack enforcement is ambiguous ("which of the 12 people in this
Slack channel should click Done?") and post-deadline escalation targets nobody.

### 30.1 Setting a Designated Contact

Designated contacts are set on the partner entity. Each partner can have one
primary contact and up to 3 backup contacts.

```
Partners → TechPartners Ltd → Contacts

  Primary contact:
    Name:   [John Smith                    ]
    Email:  [john.smith@techpartners.com   ]
    Phone:  [+44 7700 900001              ]
    Slack:  [@john-techpartners            ]  (in connected workspace)
    Telegram: [@john_techpartners          ]

  Backup contacts (used if primary is unreachable):
    1. Sarah Jones  ·  sarah@techpartners.com  [Edit]  [Remove]
    [+ Add backup]

  [Save contacts]
```

Fields are optional — fill in whichever channels the partner uses. The
designated contact is matched against inbound messages and acknowledgments
on whichever platform they use.

### 30.2 How Designated Contact Enforcement Works

When designated contact enforcement is enabled on an ack config (§19.2):

- **Telegram / WhatsApp / Line / Viber:** The bot compares the `@username` of
  whoever tapped Done against the designated contact's username for that platform.
  Mismatch: bot replies publicly in the group "Only the designated contact for
  TechPartners can confirm this action."
- **Slack:** The bot checks the user ID of whoever added the ✅ reaction against
  the designated Slack user ID stored on the contact. Mismatch: bot posts a thread
  reply and removes the reaction.
- **Email:** The link is addressed to the designated contact's email. Links from
  other addresses at the same domain are accepted but noted (not blocked) — email
  forwarding within the org is common and blocking it would be overly strict.
- **SMS:** Reply accepted only from the designated contact's phone number.

### 30.3 Contact Import from CRM

When a CRM integration is connected (§31), designated contacts can be auto-populated
from CRM contact records. The mapping is configured once:

```
Settings → CRM Integration → Contact field mapping

  Primary contact name:  [Contact: Full Name ▾]
  Primary contact email: [Contact: Email ▾]
  Primary contact phone: [Contact: Phone ▾]
  Partner company name:  [Account: Name ▾]

  Sync frequency: [Every 6 hours ▾]
  [Save mapping]
```

When a CRM contact's details change (new email, changed phone), the sync updates
the designated contact record in ChannelOps automatically.

### 30.4 Escalation Routing to Designated Contacts

When an escalation fires (§19.9), the escalation email and any auto-created ticket
are addressed to the designated primary contact — not to a generic partner name.
If no designated contact is set, escalation falls back to ops-only notification
with a warning: "No designated contact for PartnerX — escalation sent to ops only."

---

## 31. CRM Integration — Full Specification

### 31.1 Supported CRMs (Phase 2)

| CRM              | Sync direction                      | Data pulled                            |
| ---------------- | ----------------------------------- | -------------------------------------- |
| HubSpot          | CRM → ChannelOps (one-way, polling) | Companies, Contacts                    |
| Salesforce       | CRM → ChannelOps (one-way, polling) | Accounts, Contacts                     |
| Pipedrive        | CRM → ChannelOps (one-way, polling) | Organisations, Persons                 |
| Airtable         | CRM → ChannelOps (one-way, webhook) | Any configured base                    |
| Notion           | CRM → ChannelOps (one-way, polling) | Any configured database                |
| Webhook (custom) | Push from any system                | JSON payload, operator-defined mapping |

Bidirectional sync (writing ack status back to CRM) is a Phase 4 feature.
Phase 2 is read-only: ChannelOps pulls partner and contact data from the CRM.

### 31.2 HubSpot Connection Flow

```
Settings → Integrations → [Connect HubSpot]

  → HubSpot OAuth screen
  → "Allow ChannelOps to access your HubSpot account"

  ✓ Connected to HubSpot (Acme Corp workspace)

  ── Sync configuration ──────────────────────────────────────────
  Pull from:     [Companies ▾]  (creates Partners in ChannelOps)
                 [Contacts ▾]   (creates designated contacts)

  Company → Partner mapping:
    Partner name:  [Company: Name ▾]
    Partner notes: [Company: Description ▾]
    Custom field:  [Account tier] → [Company: HS_TIER property ▾]

  Contact → Designated contact mapping:
    Name:   [Contact: Full Name ▾]
    Email:  [Contact: Email ▾]
    Phone:  [Contact: Phone ▾]

  Sync schedule: [Every 6 hours ▾]

  [Preview sync (5 records) →]   [Start sync →]
```

### 31.3 Sync Preview and Conflict Resolution

Before the first sync runs, a preview shows what will be created or updated:

```
HubSpot sync preview — 47 companies, 134 contacts

  New partners to create (23):
    TechPartners Ltd  ·  FastCo  ·  GlobalCo  ·  ... 20 more

  Existing partners with changes (5):
    Acme Corp  ·  name unchanged  ·  notes CHANGED  [Review →]
    BuildCo    ·  "Account tier" field: null → Enterprise  [Accept ▾]

  Contacts to add/update:
    John Smith (TechPartners Ltd)    email unchanged, phone CHANGED
    Sarah Jones (FastCo)             new — no existing contact

  [Apply all →]   [Review conflicts first →]
```

Conflicts (CRM value differs from ChannelOps value) are surfaced before import.
The operator decides which source wins per field, or sets a global policy:
"CRM always wins" / "ChannelOps always wins" / "Ask each time."

### 31.4 Sync Scope

| Synced                                                       | Not synced                                               |
| ------------------------------------------------------------ | -------------------------------------------------------- |
| Company/Account → Partner entity (name, notes, custom fields) | Partner's connected channels (those are ChannelOps-only) |
| Contact → Designated contact (name, email, phone)            | Delivery logs                                            |
| Company deletion → Partner marked "CRM deleted" (not auto-suppressed — operator decides) | Acknowledgment records                                   |

Company deletion in the CRM does not auto-suppress the partner in ChannelOps —
a CRM cleanup might not mean the business relationship has ended. Instead, the
operator sees a badge: "CRM: deleted" and can choose to suppress or not.

### 31.5 Sync Failures

```
Settings → Integrations → HubSpot → Last sync: 2 hours ago

  ⚠ Last sync had 3 warnings:
    Row 14: Contact "anon@test.com" — email invalid, skipped
    Row 22: Company "NorthCo" — no matching partner, not created
             (auto-create is OFF — enable in sync settings)
    Row 31: Company "PartnerX" — custom field "tier" not in mapping, ignored

  [View full sync log →]   [Sync now →]
```

---

## 32. Third-Party Automation Connectors

### 32.1 Zapier

ChannelOps provides a Zapier app exposing:

**Triggers (ChannelOps → Zapier):**

| Trigger                 | Description                                       |
| ----------------------- | ------------------------------------------------- |
| Announcement sent       | When an announcement is delivered to all channels |
| Partner confirmed       | When a partner acknowledges an announcement       |
| Deadline passed         | When an ack deadline passes with non-responders   |
| Monitor alert           | When an endpoint health check trips               |
| Partner question routed | When an inbound question is classified and routed |

**Actions (Zapier → ChannelOps):**

| Action                    | Description                                            |
| ------------------------- | ------------------------------------------------------ |
| Send announcement         | Send an announcement to a named segment or tag         |
| Mark partner as confirmed | Manually ack a partner (from an external confirmation) |
| Add partner               | Create a new partner entity                            |
| Update partner field      | Set a custom field value on a partner                  |
| Create reminder           | Create a standalone reminder                           |

**Example Zap:** HubSpot deal closes → Zapier → ChannelOps `Send announcement`
to the new partner with a welcome message. No code required.

### 32.2 Make.com (formerly Integromat)

Same capabilities as Zapier via a Make.com module. Configuration is identical —
triggers and actions map 1:1. Make.com is preferred by technical operators for
its more powerful conditional logic and lower per-operation cost.

### 32.3 n8n

Self-hosted n8n users can use the ChannelOps REST API directly via n8n's
built-in HTTP Request node. An official n8n community node (`n8n-nodes-channelops`)
is published for every customer, providing a node-based UI for all API actions
without manual URL construction.

### 32.4 Webhook-to-ChannelOps (inbound trigger)

Any system that can send an HTTP POST can trigger a ChannelOps action:

```
Settings → Integrations → Inbound triggers → [+ New trigger]

  Trigger name:   [CRM deal closed → welcome message              ]
  Token:          [Generate token →]
  Endpoint:       POST https://api.channelops.io/v1/triggers/tk_abc123

  When called with:
  {
    "action": "send_announcement",
    "announcement_id": "ann_xxx",   OR   "template_id": "tpl_xxx",
    "target_segment": "tag:new-partners",
    "variables": {
      "partner.name": "{{trigger.company_name}}"
    }
  }

  [Test endpoint →]   [Save]
```

This is the no-Zapier alternative for teams with existing webhook infrastructure.

---

## 33. Content Moderation & Abuse Prevention

ChannelOps operates shared infrastructure — shared Twilio numbers, shared Slack
and Telegram bot accounts, shared email sending domains. A bad actor using the
platform to send spam, harassment, or malicious content damages every other
customer's deliverability and violates the terms of service of the underlying
platforms (Meta, Slack, Twilio, SendGrid).

### 33.1 Account-Level Safeguards

**Volume-based anomaly detection:**

The scheduler monitors outbound message volume per org. If an org sends more than
3× their rolling 7-day average in a single hour, a flag is raised:

```
⚠ Unusual send volume detected for Acme Corp (300 sends in 1 hour vs 7-day avg: 47).
  Sends are proceeding normally. This alert is for ops review.
  [Investigate →]   [Dismiss]
```

High-volume spikes are logged for compliance review. Persistent anomalies trigger
automatic temporary send suspension and an email to the Owner explaining why.

**Content scanning (optional):**

Customers can enable content scanning: every announcement body is
evaluated against a configurable blocklist (regex patterns) before send. Matches
are held for approval rather than blocked outright — a false positive on legitimate
content would be worse than the alternative.

### 33.2 Shared Infrastructure Policies

| Policy                                  | Enforcement                                                  |
| --------------------------------------- | ------------------------------------------------------------ |
| **Opt-out always honoured**             | STOP (SMS), unsubscribe (email) suppression cannot be disabled by any operator |
| **Org name prefix on SMS**              | Mandatory — cannot be removed. Carriers inspect and block bulk SMS without sender identification |
| **WhatsApp template enforcement**       | Pre-approved templates cannot be modified to remove sender identification |
| **No cold outreach**                    | Consent acknowledgment required at email/phone import. ChannelOps cannot verify consent but records that the operator acknowledged it — creating legal accountability on the operator, not ChannelOps |
| **Rate limiting per org**               | Each org is allocated a maximum of N messages per hour per platform (scales with plan size). Bursts above this are queued, not dropped |
| **Shared number reputation protection** | If a Twilio number receives more than 5 STOP replies from new recipients in 24 hours, the org is flagged for review. Shared numbers are quarantined if spam scores rise above threshold |

### 33.3 Platform ToS Compliance

ChannelOps is bound by the ToS of each integrated platform. Actions that would
violate platform ToS are blocked at the product level:

| Platform | Enforced restriction                                         |
| -------- | ------------------------------------------------------------ |
| WhatsApp | No cold-contact messages. All recipients must have an existing relationship (enforced by Meta template requirement for first contact) |
| SMS      | A2P 10DLC registration required for US numbers. Carrier filtering is independent of ChannelOps — prohibited content will be blocked by carriers regardless |
| Slack    | Messages sent via bot cannot impersonate users. Bot identity is always shown |
| Email    | Unsubscribe link is mandatory and cannot be removed          |
| Telegram | Mass-messaging unrelated users is against Telegram ToS. Bot can only message groups/channels it has been explicitly added to |

### 33.4 Account Suspension

Accounts found to violate content policies are suspended with a 24-hour notice:

```
To: owner@acmecorp.com
Subject: ChannelOps: Action required — content policy violation

We've detected sends from your account that may violate our acceptable use policy.
Your account has been placed in read-only mode pending review.

Specific sends in question: [list with timestamps]

Please reply to this email within 24 hours to explain the context.
If we don't hear back, your account will be suspended.
```

No send is deleted — the record is preserved for audit. The operator can export
their data at any point before suspension becomes permanent.

---

## 34. Reliability & Disaster Recovery

### 34.1 ChannelOps Uptime Commitment

No uptime SLA is promised as part of a plan. ChannelOps aims for high availability of the
API and scheduler and reports incidents on the status page below. Planned maintenance is
announced at least 24h ahead on `status.channelops.io`.

### 34.2 ChannelOps Status Page

`status.channelops.io` — public, always accessible, no login required.

```
ChannelOps Status
─────────────────────────────────────────────────────────────────────
Overall status:   ✓ All systems operational   (last updated 2 min ago)

Components:
  API               ✓ Operational
  Scheduler         ✓ Operational
  Slack delivery    ✓ Operational
  Telegram delivery ✓ Operational
  WhatsApp delivery ✓ Operational
  Email (SendGrid)  ✓ Operational
  SMS (Twilio)      ✓ Operational

Past 90 days:     ████████████████████████████████████████   99.96% uptime
─────────────────────────────────────────────────────────────────────
[Subscribe to updates →]  (email + SMS notifications when status changes)
```

Customers can subscribe specific channels (their own Slack ops channel,
a PagerDuty service) to ChannelOps status changes via webhook — so their on-call
engineer is alerted automatically if ChannelOps has an incident that could affect
scheduled sends.

### 34.3 Recovery Time Objectives

| Scenario                                | RTO                    | RPO              | Behaviour during downtime                                    |
| --------------------------------------- | ---------------------- | ---------------- | ------------------------------------------------------------ |
| API unavailable (single region failure) | < 15 min               | 0 (no data loss) | Failover to secondary region. Scheduler continues running in secondary |
| Scheduler goes down                     | < 5 min (auto-restart) | 0                | Jobs re-queued from BullMQ persistence. Scheduled sends that were due during downtime fire immediately on recovery, with a delivery log note: "sent late due to scheduler downtime" |
| Database unavailable                    | < 30 min               | < 5 min (PITR)   | API returns 503. Scheduler paused. On recovery, missed scheduler ticks are processed in order |
| Twilio outage                           | Platform-dependent     | N/A              | WhatsApp and SMS sends queue; fire when Twilio recovers. Operators notified via email |
| SendGrid outage                         | Platform-dependent     | N/A              | Email sends queue; fire when SendGrid recovers               |

**"Scheduler went down during my scheduled send" recovery:**

The scheduler checks, on every restart, for any scheduled sends that were due
but not fired. These are processed immediately on restart, up to 2 hours late.
If more than 2 hours late: the send is held and the operator is notified to decide
whether to send late or cancel.

```
⚠ "SDK v4 Upgrade" was scheduled for 09:00 but not sent (scheduler was down).
  It is now 11:42 — 2h 42m late.

  [Send now (2h 42m late)]   [Reschedule →]   [Cancel]
```

### 34.4 Backup Architecture

| Layer                                 | Method                               | Frequency                  | Retention |
| ------------------------------------- | ------------------------------------ | -------------------------- | --------- |
| PostgreSQL                            | RDS automated backup + WAL archiving | Continuous (PITR to 5 min) | 30 days   |
| BullMQ / Redis                        | Redis AOF persistence                | Every second               | 7 days    |
| Secrets Manager                       | AWS-managed replication              | Continuous                 | —         |
| Object storage (attachments, exports) | S3 cross-region replication          | Continuous                 | 90 days   |

Backups are tested monthly via automated restore to a staging environment.
Results are logged. Customers can request a backup restore test report
as part of their vendor review process.

---

## 35. White-Label — Full Specification

White-labeling (not built yet; open to every customer once built) means ChannelOps is completely invisible to the
end user (partner admins who install the bot, partners who receive messages, and
the operator's own team members using the dashboard). This section defines exactly
what is white-labelled and what requires custom provisioning.

### 35.1 What Is White-Labelled

| Component                    | White-label implementation                                   |
| ---------------------------- | ------------------------------------------------------------ |
| **Dashboard URL**            | `app.acmecorp.com` (CNAME to ChannelOps infrastructure)      |
| **All system emails**        | `From: "Acme Corp Comms" <no-reply@acmecorp.com>` — including account creation, approval requests, delivery summaries, trial expiry |
| **Invite page URL**          | `connect.acmecorp.com/invite/...` (CNAME)                    |
| **Partner portal URL**       | `partners.acmecorp.com/...` (CNAME)                          |
| **Bot names / usernames**    | Slack: `@AcmeCorpBot` · Telegram: `@AcmeCorpBot` · Teams: "Acme Corp" app |
| **WhatsApp Business number** | Customer's own Meta-registered number                        |
| **SMS number / short code**  | Customer's own Twilio long code or short code                |
| **Email sending domain**     | `acmecorp.com` (SPF/DKIM under the customer's domain)        |
| **Error pages**              | `/404`, `/500` styled with customer branding                 |
| **Login page**               | Branded: `app.acmecorp.com/login` with customer logo + SSO button |
| **Help link**                | Points to `help.acmecorp.com` (customer's own docs) or removed |
| **"Powered by" footer**      | Removed entirely. No ChannelOps mention anywhere in the UI   |

### 35.2 What Cannot Be White-Labelled (Limitations)

| Component                                           | Reason                                                       |
| --------------------------------------------------- | ------------------------------------------------------------ |
| Twilio's `Powered by Twilio` in SMS footers         | Twilio carrier-level requirement. Customers using their own Twilio account via BYOK bypass this |
| Meta's WhatsApp Business account verification badge | Shows "Registered business" not ChannelOps — already business-neutral |
| Line Official Account footer links                  | Line platform requirement — cannot be removed                |
| Underlying Stripe receipts                          | Billing emails come from Stripe. ChannelOps sets the statement descriptor and support email but cannot fully white-label Stripe receipts. Alternative: invoice-only billing (not built yet) |

### 35.3 Provisioning Timeline

White-label is provisioned at setup, not self-serve:

| Step                                               | Owner                    | Time      |
| -------------------------------------------------- | ------------------------ | --------- |
| Customer provides domain + CNAME targets           | Customer IT              | 1 day     |
| ChannelOps configures tenant routing               | ChannelOps onboarding    | 1 day     |
| DNS propagation                                    | —                        | Up to 24h |
| Bot provisioning (Telegram, Slack, Teams)          | ChannelOps + customer    | 1–3 days  |
| WhatsApp Business number migration or registration | Customer + Meta          | 5–15 days |
| SMS number / 10DLC registration                    | Customer + Twilio        | 5–10 days |
| SSO (Okta / Azure AD) configuration                | Customer IT + ChannelOps | 1–3 days  |

Total expected provisioning time from the start of setup: **2–4 weeks** (WhatsApp
and SMS are the longest poles). Operators can use the ChannelOps shared identity
while custom provisioning is in progress — the transition is seamless from the
partner's perspective.

### 35.4 BYOK — Bring Your Own API Keys (available to every customer)

Customers can supply their own credentials for underlying services,
avoiding any data flow through ChannelOps-managed accounts:

| Service              | BYOK support          | What it means                                                |
| -------------------- | --------------------- | ------------------------------------------------------------ |
| Anthropic            | Yes                   | Customer's Claude API key used for AI formatting + classification. Data subject to customer's Anthropic agreement |
| Twilio               | Yes                   | Customer's Twilio account. WhatsApp, SMS, and voice via their own account number and credentials |
| SendGrid / SES       | Yes                   | Email sent via customer's own SendGrid account or AWS SES    |
| Slack                | Yes (customer's own app) | Customer's own Slack app registration                        |
| AWS (infrastructure) | Phase 4               | Customer's own AWS account for full data residency control   |

---

## 36. Data Migration & Partner Import

### 36.1 Coming From Another Tool

Customers evaluating ChannelOps typically run something today — Make.com workflows,
manual copy-paste, n8n, a basic Zapier setup, or a bespoke internal tool. The
migration path must be clear before they commit to switching.

**What can be imported:**

| Data type                        | Import method      | Notes                                           |
| -------------------------------- | ------------------ | ----------------------------------------------- |
| Email lists (contacts)           | CSV upload         | Standard CSV template — name, email, phone      |
| SMS contact lists                | CSV upload         | E.164 phone format or any format (we normalise) |
| WhatsApp broadcast contact lists | CSV upload         | Phone numbers only                              |
| Partner names and metadata       | CSV upload         | One-time import; maps to partner entities       |
| Designated contacts              | CRM sync or CSV    | Linked to partners by company name              |
| Announcement history             | Not supported (v1) | Too many format differences between tools       |

**What cannot be imported:**

Announcement history from other tools is not imported in v1. ChannelOps starts
fresh — historical sends stay in the old tool for reference. The migration risk
is low: partners don't see the tool change, only the messages.

### 36.2 Bulk Channel Import — Chat Platforms

For customers with existing Slack workspaces, the OAuth + channel picker (§5.1)
handles bulk import. But for customers importing many Telegram groups where the
bot is not yet a member, a different flow is needed.

**Bulk Telegram group import via CSV:**

```
Telegram → [Import groups via CSV]

  Download template:  [CSV template →]

  Your CSV:
    group_name,        chat_id,          bot_status
    Partners EMEA,     -1001234567890,   member
    Partners APAC,     -1009876543210,   member
    Enterprise Group,  -1005544332211,   not_yet_added

  Preview (3 rows):
    ✓ Partners EMEA     — chat_id valid, bot is already a member  →  import now
    ✓ Partners APAC     — chat_id valid, bot is already a member  →  import now
    ⚠ Enterprise Group  — bot not yet added  [Generate invite link →]

  [Import 2 ready channels →]
  [Generate all invite links for pending →]
```

The `chat_id` can be obtained from Telegram's `getUpdates` API or from the
`@userinfobot` service — both are documented with step-by-step instructions
in the in-app import wizard.

### 36.3 "Parallel Run" Period

Customers often want to run ChannelOps alongside their old tool for 2–4 weeks
before fully switching. This is explicitly supported — ChannelOps is additive,
not a replacement that must be all-or-nothing. Guidance:

```
ChannelOps co-exists with your existing tools.

During your transition:
  → Use ChannelOps for new announcements to specific groups
  → Keep your old workflow for other groups until ready
  → Partners will see messages from both — consider a "we're moving to a new
    announcement system" message via your old tool before switching

No announcement is sent by ChannelOps to groups you haven't connected.
Nothing happens automatically. You are always in control.
```

---

## 37. Mobile Operator Experience

### 37.1 Scope

A mobile-responsive web app (PWA, not native) available from Phase 2. The mobile
experience is optimised for the two things operators need on mobile:

1. **Approving urgent announcements** — often happens when an admin is away from desk
2. **Reading and replying to partner questions** — incidents happen 24/7

The full composer (drafting long-form announcements) remains desktop-first. Mobile
does not try to replicate the full dashboard.

### 37.2 Mobile Views

**Mobile dashboard — simplified:**

```
┌─────────────────────────────────┐
│  ChannelOps  ≡  🔔              │
├─────────────────────────────────┤
│  ⚠ URGENT: Approval needed      │
│  "Network incident — 14 Nov"    │
│  Submitted by Sarah · 2m ago    │
│  [Preview]  [Approve]  [Reject] │
├─────────────────────────────────┤
│  ⚠ OPEN question — FastCo TG   │
│  "Error after upgrade..."       │
│  14:23  ↩ Reply                 │
├─────────────────────────────────┤
│  ✓ "SDK v4 Upgrade" sent 09:00 │
│  22/22 delivered  18 acked      │
│  [View details →]               │
├─────────────────────────────────┤
│  ─ Recent ─────────────────────│
│  Announcement sent 2h ago  ✓   │
│  Reminder fired 4h ago     ✓   │
└─────────────────────────────────┘
```

**Mobile approval:**

The approval card is optimised for speed — full message preview, one-tap approve,
reject with a short text note. The "preview on each platform" panel collapses to
an accordion on mobile (tap to expand each platform's preview).

**Mobile ops reply:**

Tapping "Reply" on a partner question opens a full-screen reply panel. The partner's
original message is shown above. The reply field is a simple textarea — no rich
text on mobile. Formatting is handled by the desktop composer; mobile is for quick
text replies.

### 37.3 Push Notifications

PWA push notifications are available from Phase 2. Operators opt in per device:

```
Settings → Notifications → Mobile push

  [✓] Approval requests
  [✓] New partner questions (classified as "incident")
  [ ] New partner questions (all classifications)
  [✓] Delivery failures
  [ ] Acknowledgment updates

  [Enable on this device →]   ← browser prompt for push permission
```

Notifications are delivered via browser push (no native app required). Tapping a
notification deep-links directly to the relevant card.

### 37.4 Session & Auth on Mobile

Mobile sessions last 30 days (vs 1 hour for desktop, with refresh). Re-auth is
required after 30 days or on suspicious activity. Biometric auth (Face ID /
fingerprint) is used to re-confirm identity before approving announcements —
an extra step worth the friction for an irreversible action.

---

## 38. API Rate Limiting, Versioning & Deprecation

### 38.1 ChannelOps API Rate Limits

These are limits on customers calling the **ChannelOps API** — separate from
the per-platform rate limits the dispatcher enforces internally.

One rate limit applies to every customer. The requests-per-minute and burst values are settings staff edit in the admin app, not tied to a plan.

Rate limit headers are included on every response:

```
X-RateLimit-Limit: 300
X-RateLimit-Remaining: 247
X-RateLimit-Reset: 1700000060
```

When a limit is exceeded, the API returns:

```json
HTTP 429 Too Many Requests
{
  "error": "rate_limit_exceeded",
  "message": "You have exceeded 300 requests/minute. Retry after 14 seconds.",
  "retry_after": 14
}
```

The `Retry-After` header is also included. Well-behaved clients back off
exponentially rather than retrying immediately.

### 38.2 API Versioning Policy

**Current version:** `/api/v1/`

**Versioning rules:**
- Breaking changes (removed fields, changed field types, changed behaviour) require
  a new API version (`/api/v2/`)
- Additive changes (new optional fields, new endpoints) are made without a version bump
- A breaking change is defined as any change that could cause a correctly-written
  v1 client to fail

**Deprecation timeline:**
- A new version is announced ≥ 6 months before the old version is sunset
- Deprecated endpoints return a `Deprecation` header: `Deprecation: Wed, 1 Jan 2026 00:00:00 GMT`
- Developer dashboard shows which deprecated endpoints the customer's API keys are calling
- Sunset emails are sent at: 6 months, 3 months, 1 month, 1 week before sunset

**Version support:**

At most two API versions are supported simultaneously. When v3 ships, v1 is
sunset. v2 is always supported until v4 ships. No customer gets a longer support window for a specific version.

### 38.3 Changelog

All API changes are documented at `channelops.io/changelog` with:
- Date
- Change type: `breaking` / `new` / `deprecated` / `fix`
- Affected endpoints
- Migration guide for breaking changes

RSS feed and email subscription available. Changes are also surfaced in the
developer dashboard: "3 new API additions since you last checked."

---

## 39. Compliance Addenda

### 39.1 Data Subject Access Requests (DSAR)

Under GDPR (EU), CCPA (California), and equivalent laws, individuals have the
right to request a copy of their personal data and the right to erasure.

**Who the data subjects are in ChannelOps:**

Individual people whose data ChannelOps may hold:
- Partners' employees (their @username in Telegram/Slack, phone number for SMS/WA,
  email address, and any messages sent to them)
- ChannelOps operator accounts (the customer's team members)

**How an operator handles a DSAR from a partner's employee:**

```
Settings → Compliance → Data Subject Requests → [+ New request]

  Subject identifier:
    Email:        [sarah@techpartners.com  ]
    Phone:        [+44 7700 900001         ]
    Telegram:     [@sarah_techpartners     ]

  Request type:
  ● Access (send them a copy of their data)
  ○ Erasure (delete all their data)

  [Generate report →]
```

**Access report contents:**

The generated report is a PDF including:
- All messages sent to channels the subject was a member of (announcement text,
  dates, platform)
- All acknowledgments recorded from this individual (tap events, email link clicks,
  SMS keyword replies attributed to their number)
- No other users' data; no internal notes; no operator-side delivery logs

The operator downloads the report and sends it to the subject manually. ChannelOps
does not send it directly — the operator controls the subject relationship.

**Erasure request:**

Erasure suppresses the identifier and purges the attribution records:
- Adds the identifier to the global suppression list (prevents future sends)
- Removes ack attribution (ack_by field set to `[erased]` for records citing this identifier)
- Does not delete the announcement or delivery log (those belong to the operator's org, not the subject)
- Deletes any stored message content that personally identifies the subject

Erasure is permanent and cannot be undone.

### 39.2 Message Archiving for Compliance

Regulated industries (financial services, healthcare, legal) are required to retain
records of all external communications. ChannelOps message archiving stores every
outbound announcement — content, recipients, timestamps — in a tamper-evident log.

**Enabling archiving (every customer):**

```
Settings → Compliance → Message Archive

  Archive retention:  [7 years ▾]   (required for MiFID II, SEC Rule 17a-4)

  Archive destination:
  ● ChannelOps-managed (included in plan)
  ○ Customer S3 bucket  [s3://acmecorp-comms-archive/channelops/  ]
                         [Test connection →]

  [Enable archiving →]
```

**What is archived:**

| Archived                                          | Not archived                                  |
| ------------------------------------------------- | --------------------------------------------- |
| Announcement source (Markdown)                    | Internal notes                                |
| All platform variants (Slack/TG/WA/etc. payloads) | Ops conversation internal notes               |
| Full recipient list per send                      | Individual partner employees' data (GDPR)     |
| Delivery status per channel                       | Inbound partner messages (monitored_messages) |
| Acknowledgment records                            | User passwords or authentication data         |

**Archive format:**

Each archived send is a JSON file stored in S3 (either ChannelOps-managed or
customer-supplied bucket):

```json
{
  "archive_version": "1",
  "org_id": "org_xxx",
  "announcement_id": "ann_xxx",
  "title": "SDK v4 Upgrade Notice",
  "source": "Please complete the v4 upgrade...",
  "sent_at": "2024-11-12T09:00:00Z",
  "sent_by": { "user_id": "usr_xxx", "email": "sarah@acmecorp.com" },
  "variants": {
    "slack": { "title": "SDK v4 Upgrade", "text": "Please complete..." },
    "telegram": { "text": "<b>SDK v4 Upgrade</b>..." }
  },
  "recipients": [
    { "target_id": "tgt_xxx", "partner": "TechPartners Ltd", "platform": "slack",
      "status": "delivered", "delivered_at": "2024-11-12T09:00:04Z" }
  ],
  "hash": "sha256:a1b2c3..."
}
```

The `hash` field is a SHA-256 of the entire record (excluding the hash itself).
On export, the hash can be verified to confirm the record has not been tampered
with since archiving.

**Legal hold:**

```
Settings → Compliance → Message Archive → Legal hold

  Active legal holds prevent records from being deleted even if the
  account is cancelled or the retention period expires.

  [+ Create legal hold]
    Matter:       [Acme Corp v PartnerX litigation          ]
    From:         [1 Jan 2024]   To:  [31 Dec 2024]
    Status:       Active — 847 records held

  [Export held records →]   [Release hold →]
```

Legal holds are permanent until explicitly released by an Owner. They override
all retention and deletion policies, including account deletion requests.

---

## 40. Churn Prevention — Deep Re-Audit: Branding, Setup Reality, and Experience Gaps

This section is a ground-up rethink of the friction audit, explicitly structured around
three root causes of churn that are present across the entire PRD:

1. **Third-party branding leakage** — the customer's partners see ChannelOps, Twilio,
   Meta, or some shared identity instead of the customer's brand
2. **Setup complexity that third parties own** — Meta verification, 10DLC registration,
   Discord app limits, Line regional restrictions — processes that burn trial time and
   goodwill with no mitigation
3. **Invisible value** — sends succeed but operators have no feedback loop that the
   platform is working; they churn out of doubt, not failure

---

### 40.1 Third-Party Branding — The Full Reality Map

§5.5.8 covers the branding table. But it understates several specific leakage
points that remain even when a customer believes they have "their brand" on a platform.

**Leakage points that persist even with display name set:**

| Leakage point                                                | Platforms affected | When it matters                                              | Fix                                                          |
| ------------------------------------------------------------ | ------------------ | ------------------------------------------------------------ | ------------------------------------------------------------ |
| Bot `@username` appears in Slack @mentions and search        | Slack              | Partners search "channelopsbot" — finds ChannelOps product page | Own username is not built yet (planned for every customer). Until then: acknowledge in branding notice |
| Telegram bot username in URL and share links                 | Telegram           | Partners share bot link — exposes `t.me/channelopsbot`       | Branded Reach Add-on gives own `@username`; make this explicit in the add-on pitch |
| WhatsApp Business Profile (About, business category, website) | WhatsApp           | Partners tap the sending number — see ChannelOps profile, not customer's | **New: Business Profile editor in ChannelOps** — customer sets About text, category, and URL; pushed to Twilio WABA profile via API |
| WhatsApp number Google search                                | WhatsApp           | Partners Google the shared Twilio number — see Twilio/ChannelOps | Dedicated number (Branded Add-on) is the only fix; make explicit in setup |
| Teams app identity in Microsoft AppSource                    | Teams              | Partners' IT team searches the app — see "ChannelOps" in the Microsoft marketplace | Own Azure Bot registration required (not built yet); document clearly |
| Discord verified bot badge                                   | Discord            | Partners see "ChannelOps" in the bot's profile page          | Own bot (not built yet). Disclose clearly in §5.8                 |
| Email ack one-click URL domain                               | Email              | Ack link goes to `channelops.io/ack/...`; partners see domain briefly | Company subdomain `acmecorp.channelops.io/ack/...` or custom domain `confirm.acmecorp.com/ack/...`, open to every customer once built |
| Partner portal URL                                           | All                | Portal at `channelops.io/portal/{token}` — partners see ChannelOps | Company subdomain `acmecorp.channelops.io/portal/...` for every customer, once built |
| Ack "powered by" in email footer                             | Email ack          | Footer text mentions ChannelOps in text-only acknowledgment emails | Footer replaceable with customer's own text, for every customer         |
| Discord unverified bot server limit                          | Discord            | Shared ChannelOps Discord bot can only join 100 servers total (Discord limit for unverified apps) | ChannelOps must maintain Discord verified app status; currently not stated in PRD. Add to §5.8 explicitly. Per-customer Discord apps are not built yet (planned for every customer) |

**WhatsApp Business Profile — new feature spec:**

```
Settings → Channels → WhatsApp → Business Profile

  Business name (as shown to recipients):  [Acme Corp Comms        ]
  About text (visible in partner's contact):  [Official comms from Acme Corp.
                                               enterprise@acmecorp.com]
  Business category:  [Technology ▾]
  Website:  [https://acmecorp.com                        ]
  Profile picture:  [Upload logo →]  (800×800px, shows in recipient's chat)

  [Save and push to WhatsApp →]  — updates within ~5 minutes

  ⚠ On the shared number: this profile is shared with all ChannelOps
    customers using the same number. Individual profile cannot be set.
    [Upgrade to Branded Reach to get a dedicated number →]
```

This is a Phase 2 feature (requires dedicated or semi-dedicated WABA
profile). Customers on the shared number see the banner explaining the limitation.

**Immediate action items for §5.5.8:**

- Partner portal and ack email link company subdomain (`acmecorp.channelops.io`) open to every customer once built
- Add Discord 100-server limit to §5.8 and the branding table
- Add "WhatsApp Business Profile" row to branding table

---

### 40.2 Platform Setup — The Hidden Complexity Map

The PRD covers friction mitigations per-platform. What it underspecifies is the
**full decision tree a customer faces before their first send is live** across
different platforms. This section maps that honestly so the product can mitigate
proactively rather than reactively.

#### 40.2.1 WhatsApp — Five Interlocking Dependencies

WhatsApp has five things that must all succeed before a customer's first real send:

```
1. Phone number (own or virtual → $2/mo Twilio)
   ↓
2. Twilio provisioning (automated, ~5 min)
   ↓
3. Meta Business Verification (1–3 days external; can fail or take 2+ weeks)
   ↓
4. Standard template approval (1–2 hours after step 3)
   ↓
5. Interactive button template approval (separate; can be rejected independently)
   ↓
6. Partner "save our number" bootstrap (done after all above)
```

**New problem: Meta Business Manager person-dependency**

Meta Business Manager ties the WhatsApp Business Account to a specific Facebook
user (the manager admin). If that person leaves the company:
- The WABA is orphaned
- Meta's recovery process is slow and requires business documentation
- ChannelOps loses the ability to act on the customer's behalf

**Fix:** ChannelOps should provision WABAs under its own Meta Business Manager
(as a "System User") and attach the customer as a business partner, not a primary
owner. This is how enterprise WhatsApp BSPs (Business Solution Providers) operate.
The customer never has personal-account dependency. Add to §5.5:

```
Your WhatsApp Business Account is managed by ChannelOps as your BSP (Business
Solution Provider). You do not need a personal Facebook account. No ChannelOps
employee is personally linked to your WhatsApp channel. If you move to a different
BSP or to your own number, your WABA can be transferred.
```

**New problem: interactive template rejection**

Meta frequently rejects interactive (button) templates for reasons unrelated to content
(formatting, button text length, category mismatch). The PRD says "both submitted
simultaneously" but doesn't handle the rejection path:

| Scenario                                | What happens today                   | What should happen                                           |
| --------------------------------------- | ------------------------------------ | ------------------------------------------------------------ |
| Both templates approved                 | Full functionality                   | No change                                                    |
| Standard approved, interactive rejected | Ack follow-ups silently lose buttons | Show warning in ack config: "WhatsApp button template pending. Until approved, follow-up reminders will use text-only format." + auto-resubmit with corrected template |
| Both rejected                           | Platform blocked                     | Escalation to ChannelOps support + customer notified; typical causes listed + editable template text for resubmission |
| Standard rejected                       | Cannot send any WhatsApp             | Same escalation path                                         |

Template rejection must surface explicitly — never silently.

**New problem: WhatsApp group vs broadcast list confusion**

Partners think "WhatsApp group" = a group chat where everyone sees each other's
messages. WhatsApp Business API reaches them via broadcast (one-to-one delivery,
like BCC). Recipients do NOT see each other.

The PRD never states this. Customers who expect partners to be able to discuss with
each other in a "group" are fundamentally wrong about what they signed up for.

```
When connecting WhatsApp:

  ⚠ WhatsApp Business API sends as a broadcast, not a group chat.

  Your partners receive the message individually and cannot see or reply to each other.
  This is a WhatsApp platform constraint, not a ChannelOps limitation.

  If you need a true group discussion, Telegram groups allow full multi-participant
  conversation and are easier to set up.

  [I understand — continue →]   [Set up Telegram instead →]
```

#### 40.2.2 SMS — A2P Campaign Type Matters More Than the PRD Acknowledges

The 10DLC registration (row 26) says "we register on customer's behalf, $4 fee."
What it doesn't say is that carriers (AT&T, T-Mobile, Verizon) approve campaigns
by use case type. The wrong campaign type leads to carrier-level filtering that is
nearly impossible to diagnose — messages are silently blocked on some carriers.

The correct campaign type for B2B partner comms (upgrade notices, incident alerts,
compliance deadlines) is `Mixed` or `Customer Care`, NOT `Marketing`. Using the wrong
type is a common mistake that leads to churn (customer thinks platform is broken
when the issue is invisible carrier filtering).

**Fix:** Campaign type is selected by ChannelOps on behalf of the customer, but the
customer must confirm their use case to ensure the right type is registered:

```
SMS Setup — US Carrier Registration

  What are you sending? (select all that apply)

  ☑ Operational notices — upgrades, maintenance, incidents
  ☑ Action requests — acknowledgment requests, compliance deadlines
  ☐ Marketing or promotions
  ☐ One-time passcodes (OTP / 2FA)
  ☐ Appointment reminders

  Based on your selections, we'll register your campaign as:
  Type: [Customer Care / Mixed]

  This type is appropriate for your use case and has the highest
  carrier approval rate for B2B communications.

  Your business information needed:
  • Legal business name:  [Acme Corp Ltd             ]
  • EIN / Tax ID (US):    [__ - _______               ]
  • Business type:        [LLC / Corporation / etc ▾]
  • Business address:     [                           ]

  [Register (free — included in plan) →]
```

This data collection step is NOT in the PRD. It must be. It blocks the first
US SMS send. Registration takes 1–2 business days.

#### 40.2.3 Line — Undisclosed Regional Restriction

Line Official Account signup is available internationally, BUT:
- The application process for Non-Japanese companies has historically been restricted
  in some periods to companies registered in Line's partner markets (Japan, Taiwan,
  Thailand, Indonesia, etc.)
- Line's API access for business messaging (the Messaging API) is available globally
  but the "Official Account" verification badge requires regional partnership
- Unverified Line bots work but show "unofficial" status to recipients — undermining trust

**Fix required in §5.6:**

```
⚠ Line setup note:

  Line Messaging API accounts are available globally. However, the "Verified"
  green badge (Official Account status) requires Line's regional verification,
  which may take longer for organisations outside Japan, Taiwan, Thailand,
  and Indonesia.

  Unverified accounts can still send and receive messages — recipients see
  an unverified account badge. For partners in Japan/Taiwan, this is noticeable
  and may reduce trust.

  If you need verified status and are outside Line's primary markets, contact
  ChannelOps support — we can assist with Line Business Connect partnerships.
```

#### 40.2.4 Discord — Shared Bot Server Limit (Critical)

Discord limits unverified bots to 100 servers. ChannelOps uses a shared bot.
Once the ChannelOps shared Discord bot exceeds 100 servers, Discord requires
the app to go through an approval process (Discord App Verification). This must
be completed before onboarding customer 101.

This is not a customer-facing friction point per se, but it IS a product-level
risk — if ChannelOps hasn't obtained Discord app verification by the time
the 100th Discord customer connects, every subsequent customer's Discord
connection will fail silently.

**Required product action:**
- Obtain Discord app verification before launch
- Document the server limit in §5.8 so customers understand that per-customer
  bots are not built yet (planned for every customer)
- For customers with multiple Discord servers, the shared bot can join
  all servers under one customer (these count toward the 100-server total)

#### 40.2.5 Google Chat — Workspace Is Not Optional

§5.3 covers Google Chat as a platform but doesn't state clearly:
- Google Chat is only available for organisations with Google Workspace
  (formerly G Suite). It is NOT available to free Gmail users.
- External guests in Spaces (what partners would be) require
  **Google Workspace Business Plus** or higher on the *partner's* side,
  not just the customer's.

This creates a silent failure: a customer sets up Google Chat, invites their
partners, and partners can't join because they're on free Gmail or a lower
Workspace tier.

**Fix:** State this explicitly at connection time:

```
Google Chat (Spaces) — prerequisites

  ✓ You need: Google Workspace (any paid tier)

  ⚠ Your partners also need: Google Workspace Business Plus or higher to
    join as external guests in Spaces. Partners on free Gmail or lower
    Workspace tiers cannot participate.

  If your partners are not on Google Workspace, consider:
  → Slack (external channel / Slack Connect)
  → Microsoft Teams (guest access is more broadly available)
  → Telegram (no account setup required for partners)

  [My partners have Google Workspace — continue →]
  [Help me pick the right platform →]
```

---

### 40.3 The "Trial Burning While Waiting" Problem

A customer signs up, picks WhatsApp + SMS (their primary use case), and:
- Day 1: Twilio provisioned, Meta verification submitted, 10DLC submitted
- Day 2–3: Waiting. Trial days 2 and 3 consumed.
- Day 3: Meta verification approved. Template submission begins.
- Day 4: Templates approved. DNS setup for email begins. 24–48h propagation.
- Day 6: Everything live. First real send happens.
- Days 6–14: 8 days of actual product usage.
- Day 14: Trial ends. Conversion decision point.

The customer has had 8 days of real usage against a 14-day clock. The first
6 days were spent on processes they couldn't control.

**Fix 1 — Trial clock pause on pending platform states:**

```
Trial status:

  14-day trial — Day 3
  ⏸ Trial clock paused while Meta Business verification is pending.
     Your remaining 11 days will begin once WhatsApp is activated.

  Platform setup:
  ✓ Telegram — active (trial clock ran here for 2 days)
  ⏳ WhatsApp — Meta verification pending (day 1 of ~2) — trial paused
  ⏳ SMS      — 10DLC registration pending (day 1 of ~2) — trial paused

  Effective trial days used: 2 of 14
```

Trial pauses for each pending external process independently. If Telegram is live
and WhatsApp is pending, the clock runs for Telegram usage. The clock only pauses
for genuinely external blockers (Meta verification, carrier registration, DNS).

Implementation: `trial_pause_events` table tracks pause start/end per org.
`effective_trial_days_used` is computed at display time. Billing (if card is
required at trial end) checks effective days, not calendar days.

**Fix 2 — "Fastest to first send" recommendation:**

At onboarding, before any platform is selected, show:

```
How quickly do you need to send your first message?

  ○ Right now (< 5 minutes)
    Best platforms: Telegram, Discord, Slack
    → Connect any of these and your first test send is live today.

  ○ Within a few hours
    Best platforms: Email (with shared sender), Slack, Microsoft Teams
    → Requires team email setup; no external approvals.

  ○ I can wait a few days
    Best platforms: WhatsApp, SMS (US)
    → These require external carrier/Meta approval. Worth the wait for reach.

  [My partners use: ________________]  ← free text; we recommend platforms
```

This sets expectations AND routes customers to value before the slow platforms
are fully set up.

---

### 40.4 The "Partners Don't Know Who's Messaging Them" Problem

This is distinct from branding. Even when branding is correct, partners can receive
a message from a bot they've never seen before, in a channel they don't recognise
as the customer's, and have no way to verify it's legitimate.

**Current mitigations:**
- Display name set
- Invite page shows customer logo
- Partner kit (§5.15) gives human-language instructions

**Gaps:**

**Gap 1: First message has no context for the partner**

The first message a partner receives from ChannelOps — before any relationship is
established — is the announcement itself. There's no "hello, this is Acme Corp
official comms channel" pre-message.

**Fix:** Optional "channel introduction message" sent once, before the first
announcement, when a partner channel is first activated:

```
Channels → FastCo Telegram Group → [Send introduction →]

  First contact message (sent once, before announcements begin):

  ┌──────────────────────────────────────────────────────────┐
  │ Hi! This is Acme Corp's official partner communications  │
  │ channel. We'll use this channel to share important       │
  │ product updates, upgrade notices, and action requests.   │
  │                                                          │
  │ Questions? Contact us at enterprise@acmecorp.com         │
  └──────────────────────────────────────────────────────────┘

  [Preview]   [Edit]   [Send introduction now →]
```

Auto-suggested when a new production channel is activated. Sending is one click.

**Gap 2: Partners can't opt into or out of specific channels**

If a partner organisation has both a Telegram group and a Slack channel connected
to ChannelOps, their members get messages on both. If they find one channel noisy
or prefer the other, they have no way to indicate a preference — the operator
has to manually suppress a channel on their behalf.

**Fix:** Partner preferences page in the partner portal (§5.16):

```
Partner Portal — FastCo — Channel Preferences

  We can reach you on the following channels:
  ☑ Telegram — FastCo Partners Group     [Preferred ★]
  ☐ Slack    — #fastco-updates           Paused by you on 14 Nov

  Pausing a channel means you'll still receive messages on your preferred channel.
  You can change this preference at any time.

  [Save preferences →]
```

This reduces "partner spam" churn — partners who feel they're getting duplicate
messages across platforms become advocates for the customer if they can self-serve.
Operators see partner preferences in the channel list.

**Gap 3: No verification that the partner's designated contact actually exists**

§30 (Designated Contact Management) allows operators to enter a Telegram username
or Slack ID as the designated contact. There's no verification that this person
exists in the channel. A typo silently means ack monitoring targets the wrong person.

**Fix:** When a designated contact is saved, ChannelOps makes a platform-appropriate
check:
- Telegram: looks up the username via bot API (returns user if found, error if not)
- Slack: looks up the user ID in the workspace member list
- Email: sends a one-time verification email ("You've been designated as the point of
  contact for [Org] communications. Reply to confirm.")
- WhatsApp/SMS: sends a one-time verification message

Verified contacts show a ✓ badge. Unverified contacts show a ⚠ with "unverified —
send to confirm."

---

### 40.5 The "Billing Metric Mismatch" Problem

Resolved: one seat plan (ADR 0020, 0029). Customers are billed per seat, not per channel or per
partner, so the number of partners and channels never changes the price. The channel count is shown
alongside the partner count for information only:

```
Your channels:  43
Your partners:  15         (avg 2.9 channels per partner)
```

---

### 40.6 The "Invisible Value" Problem

After a send, operators often don't know if the platform is actually working for them.
Delivery log shows "sent" but there's no feedback loop:
- Did partners read it?
- Did anyone click the link?
- Did the ack system actually cause partners to act faster than without it?

Without this feedback, customers churn on doubt. "This doesn't seem to be doing anything."

**Fix 1 — Platform effectiveness score per channel:**

After 30 days, each channel gets an effectiveness score visible in the channel list:

```
Channels

  FastCo Telegram Group        ✓ High engagement   (ack rate: 92%, avg 4.2h)
  EMEA Partners WhatsApp       ⚠ Low engagement    (ack rate: 31%, no replies in 14 days)
  #acme-partners (Slack)       → Good               (ack rate: 78%, 1 reply monitored)
  partners@fastco.com (Email)  ⚠ Check health       (3 bounces, 0 clicks in 30 days)
```

Clicking a low-engagement channel opens a "why this might be happening" guide:
- No read receipts on WhatsApp? Normal — WhatsApp doesn't confirm reads.
- Low ack rate? Try reducing the follow-up interval.
- Zero replies? Monitoring may need to be enabled.
- Bounces? Review email list health.

**Fix 2 — "First month in review" digest:**

30 days after first send, an automated email:

```
Subject: Your first month with ChannelOps — here's what happened

You sent 4 announcements to 43 channels (15 partners).
✓ Delivery rate: 97%  (1 temporary failure, auto-retried)
✓ Acknowledgment rate: 84% across all ack-enabled sends
✓ Avg time to partner ack: 6.3 hours

Platforms by engagement:
  Telegram: 91% ack     Email: 82% ack     WhatsApp: 74% ack

One suggestion:
  → FastCo WhatsApp hasn't acknowledged any sends in the past 30 days.
    Check if they've saved the number: [Review →]

[View full analytics →]
```

This closes the feedback loop and gives operators a concrete reason to stay.

**Fix 3 — Monitoring "what you're missing" nudge:**

For channels with monitoring off, the channel list shows:

```
FastCo Telegram Group   — monitoring off   [3 messages received — view with monitoring →]
```

When monitoring is off, ChannelOps still has access to messages (if the bot has
read permissions) but simply doesn't classify them. Show the count of unclassified
messages to create urgency without requiring monitoring to be on first.

If the bot does NOT have read permissions, show:

```
FastCo Telegram Group   — monitoring unavailable   [Enable to see partner replies →]
                          Bot needs message read access — [Update permissions →]
```

---

### 40.7 The "Too Many Platforms" Anti-Pattern

The PRD implicitly encourages connecting all platforms. The platform wizard, the
"while you wait" prompts during Meta verification, the 11-platform integration list —
all push breadth over depth.

In practice: customers who connect 8 platforms spend their time managing the
complexity rather than using the product. Delivery logs with 8 platform rows,
ack dashboards with 8 progress bars, 8 health checks to maintain.

More platforms ≠ better outcomes. Better targeting on fewer platforms = better outcomes.

**Fix — "Recommended setup" before "All platforms":**

```
Platform setup wizard — Step 1

  How do most of your partners prefer to communicate?

  ● Slack / Teams (business chat)    → Best for SaaS / enterprise partners
  ● Telegram / WhatsApp (messaging)  → Best for operators / technical teams
  ● Email (universal)                → Best for formal / regulated communications
  ● All of the above                 → Your partners are spread across many platforms

  Start with your partners' primary channel. You can always add more later.

  Recommendation for "Slack / Teams" selection:
    Connect: Slack first (5 min setup)
    Then:    Email for partners not on Slack (30 min setup incl. DNS)
    Later:   WhatsApp for mobile reach (2–3 day setup)

  [Start with Slack →]   [Show me all platforms →]
```

Also: in the dashboard, show a "Platform ROI" card 30 days after setup that
ranks platforms by send volume and ack rate. Low-ROI platforms get a nudge:

```
Discord — 0 announcements sent in 30 days
  Is this channel still active? [Yes, keep it] [Archive it →]
```

---

### 40.8 New Friction Rows — Additions to §18

These rows extend the §18 friction audit with issues identified in this re-audit.

| #   | Friction Point                                               | Root Cause                                                   | Mitigation                                                   |
| --- | ------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------ |
| 154 | WhatsApp Business Profile shows ChannelOps info — partners tap sending number and see wrong business | Shared WABA profile uneditable on shared number              | Business Profile editor in ChannelOps (dedicated number required). Shared-number customers see clear limitation notice |
| 155 | Interactive WhatsApp template rejected by Meta — ack follow-ups silently send text with no button | Meta rejects interactive templates separately from standard templates | Rejection detected at submission; operator notified; fallback to text-only shown in ack config; resubmission with corrected template auto-triggered |
| 156 | Customer assumes WhatsApp = group chat where partners reply to each other | WhatsApp Business API is broadcast (one-way), not group chat | Broadcast-vs-group clarification modal at connection time; "Telegram is better for discussion" option offered |
| 157 | SMS campaign wrong type → messages silently carrier-filtered | 10DLC campaign type must match use case; wrong type causes filtering | Use case questionnaire at 10DLC registration; ChannelOps auto-selects correct campaign type; business info collection form in setup |
| 158 | Trial burns while waiting on Meta/10DLC/DNS — customer has only 8 real days of usage | External processes consume trial days customer can't control | Trial clock pauses during verified-external-pending states; effective days tracked and shown |
| 159 | Line unverified badge reduces partner trust for non-Asian market customers | Line Official Account verification restricted by region      | Explicit notice in §5.6 setup; ChannelOps support path for Line Business Connect partnership |
| 160 | Discord shared bot hits 100-server limit — connections fail for customer 101+ | Discord verifies apps above 100 servers; shared bot must be verified | ChannelOps must obtain Discord verified app status before launch; document limit in §5.8 |
| 161 | Google Chat: partner can't join Space because they're on free Gmail | External guests require Google Workspace Business Plus on partner side | Prerequisite check at connection: "Your partners also need Workspace Business Plus. Free Gmail users cannot join." |
| 162 | WhatsApp WABA tied to individual's Facebook account — person leaves company, WABA orphaned | Meta Business Manager admin is a person, not an org          | ChannelOps provisions WABA under its own BSP account using System User; no personal account dependency; WABA transferable |
| 163 | Partners getting duplicate messages on 2+ platforms — no way for partner to set preference | No partner-facing preference mechanism                       | Partner portal channel preferences: partner can pause one channel and mark another as preferred |
| 164 | Designated contact unverified — typo means wrong person monitored silently | No verification step when contact is saved                   | Platform-specific verification: Telegram username lookup, Slack ID lookup, email verification message, WhatsApp/SMS ping |
| 165 | Channel count billing confuses customers who think in "partners" | Channel = technical unit; customer unit = partner            | Show partner count alongside channel count throughout; plan recommendation based on partner count |
| 166 | 30 days in, operator doesn't know if platform is working — churns on doubt | No feedback loop after delivery confirmation                 | Platform effectiveness score per channel; first-month digest email; monitoring "what you're missing" count for unmonitored channels |
| 167 | Connecting all 11 platforms creates management overhead, not value | Breadth-first onboarding doesn't match actual partner distribution | "Start with your partners' primary channel" wizard; 30-day Platform ROI card surfaces unused platforms; archive prompt for zero-activity channels |
| 168 | First message to a new partner group has no context — they don't know who's messaging them | No intro message before first announcement                   | Optional "channel introduction message" sent once on first channel activation; one-click from channel settings |
| 169 | Email sending domain newly set up has poor reputation — deliverability low initially | New domains need warmup; switching from established domain causes drop | Email deliverability warmup guide in docs; first-send volume capped automatically (100 → 500 → 2000/day over 2 weeks); warmup progress visible in Email channel settings |
| 170 | Annual renewal catches customer by surprise — card expired, sends stop | No renewal warning                                           | 30-day and 7-day renewal warning emails; 7-day payment grace period; queued sends held and fired on payment restore (not lost) |
| 171 | Partner portal domain says channelops.io — partners see shared product brand | Partner portal at channelops.io/portal/... on all plans      | Partner portal company subdomain (acmecorp.channelops.io) and custom domain open to every customer once built |
| 172 | "Fastest to first send" recommendation not shown at onboarding | Platform wizard shows all options equally                    | Pre-wizard question: "How quickly do you need to send?" routes to Telegram/Slack (< 5 min) vs WhatsApp/SMS (2–3 days) |
| 173 | Email warmup sends fail deliverability check if sent from fresh domain before DNS propagates | Customer clicks "Send" before DNS is fully propagated        | Deliverability pre-flight check: verifies SPF/DKIM/DMARC resolve before allowing production email send; if not resolved, shows estimated propagation time and blocks send with "Try again in Xh" |
| 174 | Adding a new partner channel requires navigating to Settings — operators lose context mid-workflow | Channel registration treated as a setup activity, not operations | Quick-add modal accessible from anywhere: composer, alert config, partner page, channel list. Never requires a page navigation. Partner creation flow surfaces channel add immediately. |
| 175 | Operator creates a new partner entity but there's no prompt to add their channels — they forget, partner misses first announcement | Partner creation and channel registration are disconnected   | Partner creation flow: "Create and add their channels now" opens the quick-add modal pre-assigned to the new partner. Inline, in the same flow. |
| 176 | Operator composing an announcement realises a new partner channel isn't in the system — has to abandon draft, go to settings, add channel, return | No channel-add shortcut in the composer                      | Composer send panel shows "Channel not here? [Add →]" link; opens quick-add modal inline; channel appears in the picker immediately after adding without disrupting the draft |
| 177 | Internal alert destination (a Slack channel for infra alerts) created in Slack but must be added to ChannelOps separately — no obvious path | No "internal channel" concept distinct from partner channels | Internal channels are added via same quick-add modal with partner field left blank; tagged "internal"; shown separately in channel list |
| 178 | New partner added on Telegram but the operator doesn't know the chat_id — has to look it up elsewhere | Chat ID is non-obvious                                       | Quick-add provides a bot-detection link to paste in the Telegram group; ChannelOps detects the chat_id automatically when a group member uses the link; no manual lookup needed |

---

### 40.9 Proposed Changes to Existing PRD Sections

Based on the re-audit above, the following existing sections need targeted amendments.
These are not new features — they are corrections to specifications already written.

**§5.5.8 Branding table — required additions:**

1. Add row: `Discord` — note 100-server shared bot limit; per-customer bot not built yet
2. Add row: `Partner portal link` — company subdomain `acmecorp.channelops.io` for every customer once built
3. Add row: `Email ack link` — company subdomain or full custom domain for every customer once built
4. Add column: "What partners can Google to find out who's behind this" — honest disclosure

**§5.6 Line — required addition:**

Full regional verification notice (as written in §40.2.3 above).

**§5.5 WhatsApp — required additions:**

- WhatsApp group vs broadcast clarification modal (§40.2.1)
- BSP System User model (no personal Facebook dependency) (§40.2.1)
- Template rejection handling table (§40.2.1)
- WhatsApp Business Profile editor feature (§40.1)

**§5.3 Google Chat — required addition:**

Workspace prerequisite for external guests (§40.2.5).

**§5.8 Discord — required addition:**

100-server limit and Discord app verification requirement (§40.2.4).

**§7 Progressive Onboarding — required additions:**

- Trial clock pause during pending external states (§40.3)
- "Fastest to first send" pre-wizard question (§40.3)
- Platform ROI card at 30 days (§40.7)
- Channel introduction message prompt (§40.4)

**§14.1 Pricing — required clarifications:**

- Partner count shown alongside channel count in plan descriptions
- Partner-count-based plan recommendation

**§23 Analytics — required addition:**

- Platform effectiveness score per channel
- First-month digest email
- "What you're missing" monitoring count for off-channels

---

## 41. Full Lifecycle Churn Audit — Before Signup to Month Six

This is the third pass, structured around the complete customer lifecycle rather
than individual features. It surfaces gaps that only appear when you trace the
full journey end-to-end: what a customer experiences before they sign up, through
the first week, through the first month, and into ongoing operations. Each gap
includes a concrete fix.

---

### 41.1 Before Signup — Expectation Gaps That Cause Early Churn

Customers arrive with assumptions. When the product doesn't match those assumptions,
they churn in the first week. Most of these mismatches can be corrected before
signup — on the pricing page, the platform comparison, or the signup flow itself.

**Gap 1: Customers don't know WhatsApp is going to take days before they commit**

A customer signs up expecting to have WhatsApp live by end of day. Meta verification
takes 1–3 days. They feel misled even though it's documented — because it's
documented inside the product, not before they sign up.

Fix: the pricing page and the platform comparison table must show setup time
estimates prominently alongside each platform, before the customer signs up:

```
Platform setup times (shown on pricing / feature comparison page):

  Telegram    ⚡ 2 minutes
  Slack       ⚡ 5 minutes
  Discord     ⚡ 3 minutes
  Email       🕐 30 minutes (DNS setup)
  SMS         🕐 1–2 days (carrier registration — US only)
  WhatsApp    📅 1–3 days (Meta business verification)
  Teams       📅 1–5 days (IT admin approval)
  Google Chat 📅 1–3 days (Workspace admin approval)
  Line        📅 2–5 days (regional verification)
```

No customer should discover a multi-day wait after they've already signed up.

**Gap 2: Customers don't know they're on shared sending infrastructure**

A customer's partners receive messages from a shared
Twilio number (SMS/WhatsApp) and a shared bot identity (Telegram/Slack). The customer
discovers this when a partner asks "who is this?" or when they Google the number.

Fix: state the shared infrastructure reality on the pricing page before signup,
not only after in §5.5.8. The pricing page should show "Sender identity" as a
row — the same table that exists post-signup in §5.5.8.

**Gap 3: The "channels" billing metric isn't explained until after signup**

Resolved: one seat plan (ADR 0020, 0029). Customers pay per seat and there is no channel cap, so the pricing page has no channel count to explain.

**Gap 4: No duplicate org detection at signup**

If a colleague has already signed up for ChannelOps, a new person from the same
company signing up creates a second, orphaned account. Two accounts, none connected,
no channels shared.

Fix: on signup, detect if the email domain already has an active ChannelOps org:

```
We found an existing ChannelOps account for acmecorp.com.

  Org: Acme Corp Comms
  Owner: sarah@acmecorp.com

  ○ Request access to the existing account (recommended)
     → Sarah will be notified and can add you as a team member.

  ○ Create a separate account
     → Use this if your team needs a completely separate workspace.

[Request access →]   [Create new account →]
```

**Gap 5: Personal Gmail vs company email at signup**

Customers who sign up with a personal Gmail account (even via "Continue with Google")
create an account that is not tied to their company domain. This causes problems
with domain-based duplicate detection, SSO, and account recovery.

Fix: if the email address used at signup is a free consumer domain (gmail.com,
outlook.com, yahoo.com, etc.), prompt:

```
⚠ You're signing up with a personal email address.

  For best results, sign up with your company email (e.g. you@acmecorp.com).
  This enables:
  • Colleague access requests from your company domain
  • Domain-based account recovery
  • SSO connection

  [Use company email instead →]   [Continue with personal email]
```

---

### 41.2 Signup and Account Creation — Remaining Friction

**Gap 6: Onboarding asks organisation name but that name is used as the bot's
display name immediately**

When an operator types "Acme Corp" as their organisation name, that becomes the
display name their partners see in messages from day one. But many companies have
a specific name they want their partners to see — "Acme Corp Partner Comms",
"Acme Corp Dev Relations", etc. — that is different from the legal org name.

Fix: the onboarding name question should distinguish the two:

```
Welcome. Let's set up your account.

Organisation name (internal, billing):
  [Acme Corp                        ]

Display name (what your partners see in messages):
  [Acme Corp Partner Comms          ]
  ← This appears in message headers and the bot's description.
     You can change it at any time in Settings → Branding.
```

**Gap 7: After signup, the platform wizard is optional — but its result shapes
everything**

The platform wizard (§5.0.1) determines which platforms are shown first, what
the onboarding checklist looks like, and what "while you wait" suggestions appear.
But it is skippable. Customers who skip it land on a generic UI with all 11 platforms
equally weighted, creating the choice paralysis the wizard was designed to prevent.

Fix: make the wizard the first screen after org name entry. Not skippable on the
first visit. "I'll configure this later" moves it to a low-priority sidebar item,
but the customer must acknowledge they're skipping it:

```
Before you set up: which platforms do your partners use?

  [Telegram] [Slack] [WhatsApp] [Teams] [Email] [SMS]
  [Discord]  [Line]  [Viber]    [Mattermost]    [Not sure →]

  [I'll figure this out later]
  ← This skips the recommendation. You'll see all platforms equally.
```

---

### 41.3 Branding — Complete Touchpoint Inventory

§5.5.8 and §40.1 cover most branding cases. These are the gaps that remain.

**Gap 8: The bot's system message when it joins a group**

When the ChannelOps bot is added to a Telegram group, WhatsApp group, or Discord
server, the platform posts an automatic system message:

```
Telegram:  "@ChannelOpsBot joined the group"
Discord:   "ChannelOpsBot joined #partner-alerts"
WhatsApp:  "[+1-415-xxxxxxx] was added to the group"
```

This is the partner's very first impression of the channel — and it names ChannelOps, not the customer's organisation. Partners ask "who added this
bot?" and the operator has to explain it's their announcement tool.

Fix: immediately after the bot joins, it sends a configurable greeting message
(the "channel introduction message" from §40.4) which arrives seconds after the
system message. This overwrites the first impression with a human-readable message
from the operator's org. The introduction message is auto-suggested from the
channel templates and the operator approves it in the dashboard:

```
A new channel is ready: FastCo Partners Group (Telegram)

  ChannelOps has joined the group. Would you like to send an introduction?

  Suggested message:
  ┌──────────────────────────────────────────────────────┐
  │ Hi FastCo team — this is the official channel for    │
  │ Acme Corp partner updates and action requests.       │
  │ You don't need to do anything; we'll post here when  │
  │ there's something important for you.                 │
  └──────────────────────────────────────────────────────┘

  [Send this →]   [Edit first →]   [Don't send]
```

**Gap 9: Telegram bot "About" text is visible to all group members**

Every Telegram bot has an "About" description visible when members tap the bot's
name. By default, this says something generic about ChannelOps. Partners
who are curious tap the bot and see the product name.

Fix: operators can set the bot's "About" text:

```
Settings → Branding → Telegram

  Bot display name:  [Acme Corp Comms        ]
  Bot "About" text:  [Official announcement bot for Acme Corp partners.
                      Questions? Email enterprise@acmecorp.com     ]
                     ← Visible when partners tap the bot in Telegram.
                     Max 120 characters.

  [Save →]
```

This updates via the Telegram Bot API.

**Gap 10: Slack app listed in workspace App Directory as "ChannelOps"**

When the ChannelOps Slack app is installed in a partner's workspace (via Slack
Connect or direct install), it appears in that workspace's app directory visible
to all workspace members and admins. It lists "ChannelOps" as the app name,
the ChannelOps logo, and a link to channelops.io.

Partners' IT administrators who review installed apps see this and may ask the
partner why they have a "ChannelOps" app installed that they don't recognise.

Fix: transparent disclosure at connection time:

```
ℹ When the bot is added to a Slack workspace, it appears in that workspace's
  installed apps list as "ChannelOps". Members and admins of the workspace
  can see this.

  Registering your own Slack app (custom name and logo) is not built yet;
  it is planned for every customer.

  [Continue with ChannelOps app]
```

**Gap 11: WhatsApp read receipts behave differently for Business API**

WhatsApp shows double blue ticks (✓✓) when a recipient reads a message. For
Business API messages, the behaviour is: single tick = delivered to server,
double tick = delivered to device. Blue ticks only appear if the recipient
has read receipts enabled AND opened the message.

Operators who watch for blue ticks as confirmation that partners have read
announcements are getting unreliable signals. Some partners have read receipts
disabled. Others receive but don't open for days. The delivery log shows
"delivered" which operators interpret as "read."

Fix: add to the WhatsApp delivery log:

```
WhatsApp — FastCo Group
  ✓ Delivered to 24 recipients
  ℹ WhatsApp does not reliably report read status. "Delivered" means the
    message reached the recipient's device, not that they read it.
    Enable acknowledgment tracking to know when partners have acted.
    [Enable ack for this announcement →]
```

**Gap 12: Discord webhook URL in logs**

For customers who connected Discord via webhook (not full bot), the webhook URL
appears in internal delivery logs and error messages. Webhook URLs are sensitive
— anyone with the URL can post to that Discord channel. The logs must redact them.

Fix: Discord webhook URLs stored encrypted; displayed in logs as
`discord-webhook/...xxxxx` (last 5 chars only). Full URL visible only in
Settings → Channels → Discord → [Show URL] with Owner authentication required.

---

### 41.4 Platform Setup — Remaining Gaps

**Gap 13: Slack multi-workspace — the customer has partners in different workspaces**

Many customers have partners who use different Slack workspaces. Partner A uses
"PartnerA.slack.com", Partner B uses "PartnerB.slack.com". These are completely
separate Slack instances — the ChannelOps bot cannot cross workspace boundaries
with one token.

The PRD mentions "one token per workspace" but doesn't walk through what the
customer sees when they want to add a Slack channel from a *different* workspace
than the one already connected.

Fix: the quick-add modal must handle this explicitly:

```
Add a Slack channel

  Connected workspaces:
  ✓ Acme Corp workspace  (acmecorp.slack.com)

  Select a channel from this workspace:
  [#partners-emea ▾]   [Add →]

  — or —

  Adding a channel from a different Slack workspace?
  [Connect another workspace →]
  → Starts a new OAuth for the second workspace.
    Both workspaces will appear in the channel picker going forward.
```

Each workspace is a separate OAuth connection. There is no limit to the number
of workspaces that can be connected.

**Gap 14: WhatsApp number migration — the customer wants to change their number**

A customer starts with a Twilio virtual number ($2/mo) and later wants to move
to their own dedicated business number. Or they start with a shared number and
upgrade to Branded Reach. Number migration on WhatsApp requires going through
Meta's transfer process — this is not documented and operators discover it only
when they try.

Fix: add to the WhatsApp settings page:

```
Settings → Channels → WhatsApp

  Current number:  +1-415-xxxxxxx  (Twilio virtual — shared)
                   [Upgrade to dedicated number →]

  Migrating to a different number:
  WhatsApp requires a migration process. Your existing conversations and
  session history do not transfer. Partners will need to save the new number.
  [Start number migration →]  → opens a guided flow with Meta migration steps
  Estimated time: 1–3 business days.
```

**Gap 15: Token/connection expiry — the reconnect UX is unspecified**

§5.13 detects disconnected channels and shows "[Reconnect →]". But what happens
when the operator clicks that button? The PRD never specifies the reconnect UX.

A customer who clicks "Reconnect" and then has to redo their entire Slack OAuth,
re-select channels, and re-configure settings will churn. If reconnecting loses
their channel configuration (tags, partner assignments, monitoring settings), it
is catastrophic.

Fix: specify the reconnect UX explicitly:

```
Reconnect Slack — Acme Corp workspace

  Your Slack connection expired. This happens when a Slack admin revokes
  the app or the token times out.

  Reconnecting takes 30 seconds and preserves:
  ✓ All channel assignments and tags
  ✓ Partner groupings
  ✓ Monitoring settings
  ✓ Delivery history and ack records

  Your settings are saved. Only the token needs to be refreshed.

  [Reconnect now →]  → Opens Slack OAuth (same as original install)
```

After OAuth completes, the system verifies that the same channels are still
accessible. If any channels are gone (deleted, renamed, bot removed):

```
✓ Reconnected. 14 of 15 channels restored.

⚠ 1 channel could not be restored:
  #old-partners (Slack) — channel no longer exists or bot was removed.
  [Remove from ChannelOps →]   [Keep as disconnected]
```

**Gap 16: What happens when you send to a platform that is not yet connected**

In the composer, an operator selects "send to: all partners" — but one partner
has a Teams channel that is still pending admin approval. What does the send UI
show?

This is not specified. Without clear handling, operators either don't notice
(partner silently skipped) or the send fails unexpectedly.

Fix: the send preview always shows the status of every matched channel:

```
Send to: All partners (23 channels matched)

  ✓ 21 channels — ready to send
  ⏳  1 channel  — pending (Teams: FastCo workspace, admin approval in progress)
               → Will send when approved. You'll be notified.
  ✗  1 channel  — disconnected (Slack: OldPartner workspace, token expired)
               → [Reconnect →] or skip this channel

  [Send to 21 ready channels →]   [Wait for all →]   [Cancel]
```

The operator always knows exactly what will and will not be sent before confirming.

---

### 41.5 Day-to-Day Operations — The Real Churn Window

Most churn doesn't happen at signup or onboarding. It happens at month 2–4 when
the initial excitement fades and the product either proves its value or doesn't.
These are the gaps in that window.

**Gap 17: "We sent but nothing happened" — no visible feedback loop without ack**

After an announcement is sent, the delivery log shows "✓ Delivered to 23 channels."
For customers who haven't enabled acknowledgment tracking, that is all they see.
They never know if partners read it, acted on it, or ignored it. After 2–3 sends
with no visible outcome, they question the product's value.

Fix: the post-send confirmation screen surfaces the ack prompt every time for
non-ack announcements, with a concrete outcome hook:

```
✓ Sent to 23 channels.

  You'll never know if partners actually acted on this without ack tracking.
  [Enable ack tracking on your next announcement →]

  ← This nudge appears on every send without ack tracking, for the first 5 sends.
     After 5 sends it becomes a smaller sidebar card.
```

**Gap 18: The approval workflow blocks a send when the approver is on holiday**

If approval mode is enabled and the designated approver is unavailable (on leave,
sick, resigned), ALL announcements queue indefinitely. There is no visible "approval
is stuck" warning beyond the status showing "pending approval."

Fix: two additions to the approval workflow:

1. Timeout with notification: if an announcement has been pending approval for
   longer than the configured approval window (default: 4 hours), an escalation
   email is sent to the Owner:

   ```
   Subject: Approval stuck — "SDK v4 Upgrade" has been waiting 4h

   Sarah submitted this announcement 4 hours ago. It is still waiting for approval.
   Approver: James Park (james@acmecorp.com)
   Scheduled send time: Today at 5pm (2h from now)

   [Approve now →]   [Reassign to another approver →]   [View announcement →]
   ```

2. "Out of office" state for approvers: any Admin can set themselves as
   unavailable, which auto-routes their queue to a backup approver:

   ```
   Settings → Approval → [Set me as unavailable]
   Auto-route my pending approvals to: [Sarah Chen ▾]
   Until: [14 Nov 2025]
   ```

**Gap 19: No search within the channel list**

A customer with 100+ channels cannot find a specific channel without scrolling.
The partner grouping helps but within a partner there can be 5–10 channels.

Fix: a search bar at the top of the channel list with instant filtering:

```
Channels  [Search channels, partners, or tags...     ]  [+ Add channel]

  Showing 3 of 87 channels matching "fastco"

  FastCo Partners Group    Telegram   · FastCo  · production  ✓
  #fastco-updates          Slack      · FastCo  · production  ✓
  fastco@fastco.com        Email      · FastCo  · production  ✓
```

Search matches against: channel name, partner name, tag, and platform.

**Gap 20: Reminder follow-ups counting as broadcasts — hidden cost**

An operator enables ack tracking on an announcement and sets 3 follow-up reminders.
They have 50 channels. The announcement = 1 broadcast. Each follow-up = 1 broadcast
× 50 channel targets = 50 broadcast events. With 3 follow-ups, they've consumed
150 broadcasts for one announcement. Against a small monthly allowance (100 broadcasts), this one
announcement can exhaust it.

This is not disclosed anywhere in the ack setup flow.

Fix: show broadcast cost estimate before enabling ack:

```
Enable acknowledgment tracking

  Reminder interval:     [Every 24h ▾]
  Max follow-ups:        [3]
  Target channels:       23 channels

  Broadcast cost estimate:
    1 announcement send   =  1 broadcast
    Up to 3 follow-ups    =  up to 3 broadcasts
    Total for this send:     up to 4 broadcasts

  Your allowance: 62 broadcasts remaining this month
  ⚠ After this send you will have 58 broadcasts remaining.

  [Enable ack →]   [Adjust settings]
```

**Gap 21: Partners receive follow-ups after they've already acted — relationship damage**

The most painful experience for a partner: they acknowledged on Telegram, but
they're still receiving follow-up reminders on WhatsApp. The cross-channel
deduplication (§19.5) should prevent this, but it only works when the ack is
recorded in the system. If the partner acknowledged via a manual reply (not
using the ack button), the system doesn't know.

Fix: free-text ack detection in monitoring. When monitoring is enabled on a channel,
the classifier already identifies `ack` classification. Wire this into the ack
system: if a monitored message is classified as `ack` and the sender is the
designated contact (or any group member if no designated contact is set),
automatically mark that channel as acknowledged:

```
Ack dashboard — "SDK v4 Upgrade"

  FastCo                    ✅ Confirmed
    Telegram group:  ✅ Button tap by @fastco_alice  (14 Nov 14:23)
    WhatsApp group:  ✅ Auto-detected reply: "Done, upgraded"  (14 Nov 14:31)
                        ↑ Monitoring detected acknowledgment — follow-ups stopped
```

This makes ack detection robust for partners who reply in natural language
instead of tapping the button.

**Gap 22: "The bot went quiet" — operators don't notice token expiry until a send fails**

A Slack token expires at 11pm on a Tuesday. The operator doesn't log in until
Friday. A scheduled send on Thursday ran, skipped the Slack channel (token expired),
and the operator discovers 3 days later that 8 partners didn't receive the announcement.

The channel health check (§5.13) detects this, but only during active polling.
Notification is sent to the Owner by email — but if the owner doesn't check email
until Friday, the same problem applies.

Fix: escalation for health issues on channels that have sent recently:

```
Email subject: ⚠ Action needed — Slack channel disconnected (sent 2d ago)

  #fastco-updates (Slack) disconnected 2 days ago.
  This channel last sent an announcement 2 days ago.

  Your last announcement ("SDK v4 Upgrade") may not have reached FastCo via Slack.
  [Check delivery log →]   [Reconnect Slack →]
```

Additionally: a banner on the dashboard for disconnected channels that have sent
recently, not just disconnected channels in general:

```
⚠ 2 channels disconnected since your last announcement.
   FastCo Slack, EMEA Teams   [Review →]
```

**Gap 23: Shared number reputation contamination — not disclosed**

On shared Twilio numbers, if another ChannelOps customer
on the same number sends content that violates carrier policies or Meta ToS,
all customers on that number are affected: deliverability drops, messages are
filtered, or the number is flagged.

Customers discover this when their previously-working SMS or WhatsApp starts
failing — and they cannot diagnose the root cause because it's another customer's
behaviour, not theirs.

Fix: this risk must be disclosed at signup:

```
Shared sending infrastructure

  Your messages are sent via shared Twilio numbers used by multiple ChannelOps
  customers. This keeps the price low but means:

  • Your sender reputation is shared. If another customer's messages cause
    carrier or Meta complaints, it may affect your deliverability.
  • ChannelOps monitors shared number health and can re-route your sends to
    a clean number if a shared number is flagged.
  • For isolated reputation, use a dedicated number:
    WhatsApp/SMS: $2–5/mo add-on
    Branded Reach add-on: dedicated number + brand registration

  [I understand →]   [Get a dedicated number →]
```

**Gap 24: Partners can't opt out of individual channels — only operators can suppress**

A partner organisation uses both a Telegram group and an email list. They find
the Telegram group more useful and want to stop receiving emails. They have no
way to express this preference — they would have to ask the operator to suppress
the email channel manually, which the operator may forget or delay.

This was touched on in §40.4 but needs clearer specification. The partner portal
channel preferences feature is the fix — and it needs to generate a notification
to the operator when a partner changes a preference:

```
Operator notification:

  FastCo has paused the email channel from the partner portal.
  They have marked Telegram as preferred.

  [Review →]   [Re-enable email for FastCo]
```

**Gap 25: No operator-visible "last read" equivalent — operators can't tell if
partners are even opening their channels**

Partners receive announcements. The operator knows the message was delivered
(delivery log). But if a partner has muted the Telegram group, left the Slack
channel, or is ignoring email, the operator has no signal at all — until an ack
deadline passes with no response.

Fix: activity indicators per channel, driven by monitoring data:

```
Partners → FastCo

  Telegram group:  Last activity 3 days ago (2 messages from group members)
  Slack channel:   Last activity 47 days ago  ⚠ Possibly inactive
  Email:           No replies in 90 days  ⚠ Check deliverability

  [Check on FastCo →]  ← prompt to send a check-in
```

Where monitoring is off, the last-activity indicator is derived from ack records
and delivery timestamps rather than message content.

---

### 41.6 Pricing — Ambiguities That Cause Surprise and Churn

**Gap 26: WhatsApp message costs — "absorbed" is too vague**

"Twilio cost absorbed into plan" is the current pricing statement. Twilio's
WhatsApp Business API pricing is:
- Utility messages (transactional): ~$0.005–0.01 per message (varies by country)
- Marketing messages: ~$0.025–0.08 per message (varies by country)
- Authentication messages: lower

A customer with 200 WhatsApp recipients sending daily would generate significant
Twilio costs that ChannelOps absorbs. There must be a fair-use cap:

Fix: specify and display the WhatsApp fair-use cap:

One fair-use cap applies to every customer. The included messages per month and the overage rate are settings staff edit in the admin app, not tied to a plan.

Customers approaching their cap see a warning 7 days before month end. Overage
is charged to the payment method on file with a separate line item.

**Gap 27: AI classification count — what is "one classification"**

"$0.02/classification overage" — but one classification is one AI API call, which
happens once per inbound monitored message. With monitoring on 50 channels
receiving 20 messages/day each, that is 1,000 classifications/day = 30,000/month.
With an allowance of 75,000 AI classifications, a moderately active monitoring
setup uses roughly half of it. Customers with 250 monitored channels
could hit a 300,000 limit.

Customers need visibility:

Fix: show AI classification usage in the analytics dashboard alongside broadcast usage:

```
Usage this month

  Broadcasts:            47 / 500         (9%)
  AI classifications:    28,400 / 75,000  (38%)
  WhatsApp messages:     2,100 / 10,000   (21%)
  Email sends:           4,200 / 10,000   (42%)
  Channels:              43
```

One number per resource, one bar per resource, on the dashboard and in
Settings → Billing → Usage.

**Gap 28: Annual billing — what happens to a scheduled campaign if the customer
cancels mid-year**

The PRD specifies "pro-rata refund for unused months" on annual cancellation. But
if the customer has scheduled announcements for the next 3 months, those are queued
in the system. When the account downgrades to read-only (post-cancellation), those
scheduled sends do not fire.

Partners who were expecting an announcement receive nothing. The operator may not
realise this.

Fix: on annual cancellation, the flow must show:

```
Cancel subscription — Acme Corp

  You have 3 announcements scheduled after your cancellation date:
  • "Q4 Partner Update" — scheduled 15 Dec
  • "Year End Notice"   — scheduled 28 Dec
  • "Q1 Roadmap"        — scheduled 10 Jan

  These will NOT send after cancellation.

  ○ Cancel and discard scheduled sends
  ○ Send all scheduled sends now, then cancel
  ○ Download a copy of these drafts before cancelling

  [Continue with cancellation →]   [Keep subscription]
```

---

### 41.7 New Friction Rows — Additions to §18

| #   | Friction Point                                               | Root Cause                                                   | Mitigation                                                   |
| --- | ------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------ |
| 179 | Customer signs up expecting WhatsApp today — discovers 1–3 day wait after signup | Multi-day waits not shown before signup                      | Setup time estimates per platform shown on pricing page before signup |
| 180 | New customer discovers they're on shared sending infrastructure after first partner asks "who is this?" | Shared infrastructure not disclosed pre-signup               | Shared vs dedicated sender row shown before signup, same as §5.5.8 |
| 181 | "20 channels" in pricing means 10 partners on 2 platforms — customer thought it meant 20 partners | "Channel" as billing unit not defined on pricing page        | Resolved: one seat plan (ADR 0020, 0029); there is no channel count in pricing |
| 182 | Two colleagues sign up separately — two orphaned accounts, no channels shared | No duplicate org detection                                   | Email domain match at signup → "your colleague already has an account, request access?" |
| 183 | Signing up with personal Gmail creates an account not tied to company domain — breaks domain-based features | No guidance toward company email                             | Soft prompt to use company email if free consumer domain detected |
| 184 | Org name at signup used directly as partner-facing display name — wrong name in messages | No distinction between internal org name and partner-facing display name | Separate fields: "Organisation name (billing)" and "Display name (what partners see)" |
| 185 | Bot system message "@ChannelOpsBot joined the group" is the partner's first impression — ChannelOps-branded | Platform-generated system messages can't be controlled       | Auto-suggested introduction message sent seconds after bot joins, turning the second impression into the real first impression |
| 186 | Telegram bot "About" text shows ChannelOps description — partners see product brand when they tap the bot | Shared bot About text not customisable by default | Bot About text editor for every customer — updates via Telegram Bot API |
| 187 | Slack app appears as "ChannelOps" in partner workspace app directory — confuses partner IT admins | Shared Slack app registration shows product brand            | Disclosed at connection time; own Slack app registration is not built yet (planned for every customer) |
| 188 | WhatsApp double-tick read receipts misread as "partner has read" — delivery ≠ read | Business API delivery semantics differ from personal WhatsApp | Inline note in delivery log: "delivered to device ≠ read"; ack prompt shown |
| 189 | Discord webhook URL stored and displayed in logs — security risk | Sensitive URL shown in cleartext                             | Webhook URLs stored encrypted; displayed as partial (last 5 chars only); full URL requires Owner auth |
| 190 | Customer has partners in 3 different Slack workspaces — not obvious you can connect multiple workspaces | Multi-workspace case undocumented                            | Quick-add modal shows connected workspaces with "Connect another workspace →" option clearly visible |
| 191 | WhatsApp number migration — customer wants to change number, discovers multi-day Meta migration | Migration process not documented                             | WhatsApp settings page shows migration guide and "Start number migration →" guided flow |
| 192 | Reconnect flow after token expiry potentially loses channel configuration — customer redoes all settings | Reconnect UX unspecified                                     | Reconnect is token-refresh only; all settings preserved; confirmed with pre-reconnect "what is preserved" screen |
| 193 | Sending to unconnected platform in "send to all" shows no warning — platform silently skipped | Pending/disconnected channels in send targeting not surfaced | Send preview always shows every matched channel with status; operator sees pending/skipped before confirming |
| 194 | Approval workflow blocks all sends when approver is on holiday — no escalation | No approver availability model                               | "Set as unavailable" with auto-route to backup; timeout escalation to Owner after configurable window |
| 195 | No search in channel list — 100+ channels requires endless scrolling | Channel list has no search                                   | Search bar with instant filtering across channel name, partner, tag, and platform |
| 196 | Ack follow-up reminders counted as broadcasts — one ack campaign depletes monthly allowance unexpectedly | Broadcast cost of follow-ups not shown at ack setup          | Broadcast cost estimate (1 + up to N follow-ups) shown before enabling ack, with current remaining count |
| 197 | Partner receives follow-up reminders after replying in natural language — ack not detected | Free-text ack replies not wired to ack system                | Monitoring classifier ack detections auto-mark channel as acknowledged; shown in ack dashboard with "(auto-detected)" label |
| 198 | Token expiry detected but operator doesn't check email for 3 days — announcement already skipped silently | Notification exists but urgency insufficient                 | Extra banner on dashboard for channels that disconnected since a recent send; escalation email if a send was affected |
| 199 | Shared number reputation contamination — another ChannelOps customer damages shared number health | Shared infrastructure risk not disclosed                     | Shared infrastructure risk section on pricing page; ChannelOps health monitoring re-routes affected customers to clean number |
| 200 | Partner wants to stop email but keep Telegram — no self-service option | Partner preferences require operator action                  | Partner portal channel preferences: partner pauses individual channels; operator notified |
| 201 | WhatsApp message overage cost undefined — "absorbed" creates unlimited cost expectation | No fair-use cap on WhatsApp messages                         | WhatsApp message inclusion with overage rate defined in pricing table |
| 202 | AI classification count ambiguous — customers don't know they may hit limits with monitoring enabled | No classification usage visibility                           | Classification usage shown in dashboard usage bar alongside broadcasts and channels |
| 203 | Scheduled announcements silently not sent after annual cancellation — partners get nothing | Scheduled sends in cancellation flow not surfaced            | Cancellation flow lists all future scheduled sends with: discard / send now / download options |

---

## 42. Brand & Visual Identity

### 42.1 Product Name

**Current working title: ChannelOps**

Assessment: functional but generic. "Ops" is one of the most overloaded words
in B2B SaaS (DevOps, MLOps, RevOps, SecOps, DataOps). "Channel" is ambiguous
outside tech contexts — it means TV channels or sales channels to non-technical
audiences. Together the name reads like a tool category, not a product. "We use
ChannelOps" sounds like saying "we use project management."

**Recommended alternatives (in order of preference):**

| Name         | Core concept                                    | Why it works                                                 |
| ------------ | ----------------------------------------------- | ------------------------------------------------------------ |
| **Relay**    | You relay critical messages to every partner    | One word, verb and noun, clean, memorable. "We use Relay." "Sent via Relay." Natural in a sentence. |
| **Dispatch** | You dispatch announcements; ops-native language | Strong action word. Implies deliberate, official communication. Enterprise-appropriate. |
| **Cascade**  | Announcements flow outward across all channels  | Visual metaphor. Implies reach, sequence, and completeness.  |
| **Herald**   | Classical word for an official messenger        | Distinctive, positions announcements as important. Immediately understood. |

**Decision required before launch.** The name affects domain, Slack app name,
Telegram bot username, email sender identity, and every partner-facing touchpoint.
Changing after launch is costly.

Until a final name is decided, this document uses **ChannelOps** as the placeholder.

---

### 42.2 Brand Personality

Three words: **precise, reliable, calm.**

Not exciting. Not playful. The operator using this product is managing something
that matters — partner upgrade deadlines, incident notifications, compliance
actions. The product's visual identity should reinforce that they are in control
and nothing is being hidden from them.

**What this means in practice:**

| Do                                                           | Don't                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------ |
| Use colour to communicate status                             | Use colour decoratively                                      |
| Show data densely — operators can handle it                  | Pad with whitespace to look "clean"                          |
| Animate to indicate progress (send in flight, checking status) | Animate for delight (bounce, confetti, parallax)             |
| Celebrate the first successful send                          | Celebrate every action                                       |
| Say what happened and what to do next                        | Say what happened and leave the user to figure out next steps |
| Use the customer's vocabulary per platform                   | Use internal technical terms in the UI                       |

**Voice and tone:**

- Short sentences. One idea per sentence.
- Active voice. "Your message was delivered to 23 channels." Not "23 channel deliveries were completed."
- No jargon in customer-facing copy. "Your connection expired" not "OAuth token revocation detected."
- No filler. "Connected." not "Great news — your channel has been successfully connected!"
- Honest about limits. "WhatsApp requires 1–3 days for Meta approval. We cannot shorten this." Not "Almost there!"

---

### 42.3 Logo

**Mark concept: unified fan-out**

The visual metaphor that fits this product: one source, many destinations,
all reached. Not a megaphone (implies one-to-many broadcast, spam-adjacent).
Not network nodes (generic, overused in B2B SaaS). Not chat bubbles (consumer).

The mark is a compact geometric shape — a solid square or circle representing
the operator's organisation — with three to four clean horizontal lines extending
rightward, each terminating in a small filled circle. These endpoints represent
distinct partner channels.

```
  ■ ──────● Slack channel
    ──────● Telegram group
    ──────● WhatsApp group
    ──────● Email list
```

Simplified to an abstract version without literal meaning:

```
  ■ ─●
    ─●
    ─●
```

This mark works at:
- 512px: full detail, all lines and endpoints visible
- 128px: mark + wordmark in lockup
- 32px: mark alone, lines still readable
- 16px favicon: reduced to the square mark with two lines

**Wordmark:**

Geometric sans-serif. Inter or Neue Haas Grotesk at weight 500 (medium).
Not bold — the product is precise, not loud. Not light — it needs presence.
All lowercase preferred if the final name is short (relay, dispatch).

```
■ ─●   relay
  ─●
  ─●
```

Or, if uppercase is needed for brand authority:

```
■ ─●   RELAY
  ─●
  ─●
```

Test at all sizes before committing. The mark must work as a standalone
icon in Slack, Telegram, Discord, Teams, and browser favicons.

---

### 42.4 Colour System

**Design constraint:** This product has four semantic colours with fixed meaning
throughout the UI. The brand accent must be clearly distinct from all four.

```
Semantic colours (not available as brand accent):
  ● Success / delivered / confirmed  →  green family
  ● Warning / pending / attention    →  amber family
  ● Error / failed / disconnected    →  red family
  ● Inactive / historical / test     →  grey family
```

**Brand accent: Indigo — `#4F46E5`**

Indigo sits clearly outside all four semantic families. It reads as deliberate
and precise — not exciting, not alarming. It is unowned in the communications
and operations SaaS space (Slack is purple-violet, Linear is violet, Notion is
near-black, Intercom is navy-blue — none are indigo).

**Full design token set:**

```
─── Brand ───────────────────────────────────────────
  --color-brand:          #4F46E5   indigo-600   (primary buttons, links, active mark)
  --color-brand-hover:    #4338CA   indigo-700   (button hover, pressed)
  --color-brand-light:    #EEF2FF   indigo-50    (selected row bg, pill bg)
  --color-brand-border:   #C7D2FE   indigo-200   (focus ring, selected border)

─── Surface (light mode default) ────────────────────
  --color-bg:             #F8FAFC   slate-50     (page background)
  --color-surface:        #FFFFFF   white        (card, panel, modal)
  --color-surface-subtle: #F1F5F9   slate-100    (table stripe, sidebar bg)
  --color-border:         #E2E8F0   slate-200    (dividers, input borders)
  --color-border-strong:  #CBD5E1   slate-300    (table headers, section dividers)

─── Text ─────────────────────────────────────────────
  --color-text:           #0F172A   slate-900    (primary content)
  --color-text-secondary: #475569   slate-600    (labels, captions, secondary)
  --color-text-disabled:  #94A3B8   slate-400    (disabled states, placeholders)
  --color-text-inverse:   #FFFFFF   white        (text on brand-colour backgrounds)

─── Semantic ─────────────────────────────────────────
  --color-success:        #059669   emerald-600  (delivered, confirmed, healthy)
  --color-success-light:  #ECFDF5   emerald-50   (success row bg, pill bg)
  --color-warning:        #D97706   amber-600    (pending, degraded, attention)
  --color-warning-light:  #FFFBEB   amber-50     (warning row bg)
  --color-error:          #DC2626   red-600      (failed, disconnected, critical)
  --color-error-light:    #FEF2F2   red-50       (error row bg)
  --color-info:           #0284C7   sky-600      (informational, in-progress)
  --color-info-light:     #F0F9FF   sky-50       (info row bg)

─── Dark mode overrides ──────────────────────────────
  --color-bg:             #0F172A   slate-900
  --color-surface:        #1E293B   slate-800
  --color-surface-subtle: #0F172A   slate-900
  --color-border:         #334155   slate-700
  --color-border-strong:  #475569   slate-600
  --color-text:           #F1F5F9   slate-100
  --color-text-secondary: #94A3B8   slate-400
  --color-text-disabled:  #475569   slate-600
  (Brand and semantic colours unchanged in dark mode)
```

**Why light mode default:**

This product is used by partner managers, comms teams, and ops managers — not
exclusively by engineers. Light mode is more accessible to non-technical users,
easier for data-dense layouts with tables and logs, and the expected default for
a B2B SaaS dashboard used during business hours. Dark mode is a first-class option,
not an afterthought — designed and tested equally. Operators who prefer dark mode
(common among technical users) get a properly designed experience, not just an
inverted light theme.

**Colour use rules:**

| Colour        | Where it appears                                             | Where it never appears                                      |
| ------------- | ------------------------------------------------------------ | ----------------------------------------------------------- |
| Brand indigo  | Buttons, links, active nav item, logo mark, focus ring, checkboxes, selected state | Status indicators, alert banners, delivery log rows         |
| Success green | Delivered status, confirmed ack, healthy channel, connected indicator | Buttons, nav, decorative elements                           |
| Warning amber | Pending approval, degraded health, approaching limit, missing field | Positive outcomes, primary actions                          |
| Error red     | Failed send, disconnected channel, form validation error     | Any non-error state                                         |
| Slate grays   | Everything else                                              | Do not use for status — grey means inactive/historical only |

---

### 42.5 Typography

```
─── Typefaces ────────────────────────────────────────
  UI / body:      Inter (variable weight, 400–600)
  Monospace:      JetBrains Mono (announcement IDs, channel IDs, code blocks,
                  webhook payloads, JSON, log entries)
  Fallback stack: system-ui, -apple-system, sans-serif

─── Scale ────────────────────────────────────────────
  --text-xs:    11px / 1.4   (table headers, badges, timestamps)
  --text-sm:    13px / 1.5   (secondary labels, captions, helper text)
  --text-base:  15px / 1.6   (body text, form labels, table rows)
  --text-lg:    17px / 1.5   (card titles, section headings)
  --text-xl:    20px / 1.4   (page headings)
  --text-2xl:   26px / 1.3   (modal titles, major headings)
  --text-3xl:   32px / 1.2   (marketing/landing only)

─── Weights ──────────────────────────────────────────
  Regular:    400   (body text, form input values, table cell content)
  Medium:     500   (labels, nav items, form field labels)
  Semibold:   600   (headings, button text, status badges, emphasized values)
  Bold:       700   (used sparingly — announcement titles in send preview only)
```

**Typography rules:**

- Never use italic in the UI — it implies emphasis that conflicts with status colours
- Monospace for all identifiers: `ann_001`, `tgt_abc123`, channel IDs, timestamps in logs
- Numbers in tables: tabular-nums (lining figures, fixed-width) so columns align
- Long partner names: truncate with ellipsis and show full name on hover, never wrap mid-word in a table cell
- Error messages: always same size as surrounding text — never larger, never red+large (that's panic-inducing)

---

### 42.6 Iconography

**Icon style: outline, 1.5px stroke, 20×20 grid**

Consistent with Heroicons (which aligns with Tailwind CSS, the recommended
styling system). Fills used only for filled/active state of toggleable icons
(e.g., monitoring toggle: outline = off, fill = on).

**Required icon set (must exist before launch):**

| Icon                   | Used for                        |
| ---------------------- | ------------------------------- |
| `arrow-up-right`       | External link, open in platform |
| `bell`                 | Notification, alert             |
| `bolt`                 | Urgent flag, emergency          |
| `check-circle`         | Confirmed, delivered, success   |
| `clock`                | Scheduled, pending, countdown   |
| `exclamation-triangle` | Warning, degraded, attention    |
| `paper-airplane`       | Send action                     |
| `chat-bubble`          | Conversation, monitoring, reply |
| `link`                 | Channel link, URL               |
| `users`                | Partners, team                  |
| `cog`                  | Settings                        |
| `magnifying-glass`     | Search                          |
| `plus`                 | Add channel, add partner, new   |
| `x-circle`             | Failed, error, remove           |
| `arrow-path`           | Retry, refresh, reconnect       |
| `eye`                  | Monitoring active               |
| `eye-slash`            | Monitoring off                  |
| `shield-check`         | Verified, secure                |
| `calendar`             | Scheduled send                  |
| `document-text`        | Announcement draft              |
| `chart-bar`            | Analytics, delivery stats       |

All icons ship in two weights: outline (default) and solid (active/selected state).
No custom illustrated icons at v1 — consistency over creativity.

---

### 42.7 Spacing and Layout

**Base unit: 4px**

All spacing, padding, margin, border-radius, and component sizing uses multiples
of 4px. This is the Tailwind CSS default and produces a consistent, tight,
professional feel suitable for data-dense dashboards.

```
─── Key spacing values ───────────────────────────────
  4px   (1)   micro gap — icon to label, badge padding
  8px   (2)   small — table cell padding vertical, input padding
  12px  (3)   medium — table cell padding horizontal
  16px  (4)   base — card padding, section gap
  24px  (6)   large — between major sections
  32px  (8)   xl — page margin, empty state padding
  48px  (12)  2xl — marketing/landing only

─── Border radius ────────────────────────────────────
  4px   buttons, inputs, badges
  8px   cards, panels, dropdowns
  12px  modals
  full  avatar, status dot, toggle
```

**Layout principles:**

- **Left nav sidebar:** fixed width 240px, collapsible to 56px (icon rail) on
  narrow viewports. Contains: Dashboard, Channels, Partners, Announcements,
  Reminders, Analytics, Settings.
- **Content area:** max-width 1280px, centred, 32px horizontal padding.
- **Right panel / detail view:** slides in at 480px wide (partner detail,
  announcement detail, conversation card) — does not navigate away from list.
- **Tables:** full-width within content area. Fixed columns for status and
  actions. Sticky header. Rows: 44px height (comfortable tap target on touch).
- **Modals:** max-width 560px (standard), 720px (composer), 920px (send preview).
  Always vertically centred. Backdrop: black at 40% opacity.

---

### 42.8 Component Design Decisions

**Status badges:**

Every status in the system has a consistent badge:

```
  ● Connected        indigo-100 bg  · indigo-700 text  · indigo dot
  ● Pending          amber-100 bg   · amber-700 text   · amber dot
  ● Failed           red-100 bg     · red-700 text     · red dot
  ● Disconnected     red-100 bg     · red-700 text     · grey dot
  ● Inactive / Test  slate-100 bg   · slate-600 text   · grey dot
  ● Monitoring on    emerald-100 bg · emerald-700 text · green dot (pulse animation)
```

The pulse animation on the "monitoring on" dot is the only ambient animation
in the entire UI. It indicates a live, active state. Nothing else pulses.

**Buttons:**

```
  Primary:    indigo bg (#4F46E5), white text, indigo-700 on hover
  Secondary:  white bg, slate-200 border, slate-700 text, slate-100 on hover
  Danger:     white bg, red-300 border, red-700 text → red-600 bg on confirm step
  Ghost:      transparent, indigo text, indigo-50 bg on hover
  Disabled:   slate-100 bg, slate-400 text, no hover state, cursor-not-allowed
```

Buttons always have a visible text label. Icons are decorative, not the sole
indicator of action. Destructive actions (delete, disconnect, cancel) require a
two-step confirmation — the danger style button only appears on step 2.

**Empty states:**

No blank pages. Every empty state has:
1. A relevant icon (outlined, slate-300)
2. A single-sentence explanation of why it is empty
3. One primary action that addresses the empty state

```
Example — no channels yet:
  ○  (icon: link)
  No channels connected yet.
  [+ Add your first channel →]
```

```
Example — no announcements sent:
  ○  (icon: paper-airplane)
  You haven't sent any announcements yet.
  [Compose your first announcement →]
```

**Loading states:**

Skeleton screens, not spinners. Tables and cards show grey shimmer rectangles
in the shape of the expected content. No full-page loading spinners. No "Loading..."
text. Components load independently — a slow analytics panel doesn't block
viewing the channel list.

---

### 42.9 Motion and Animation

**Principle: motion communicates, it does not decorate.**

| Motion                           | Purpose                            | Duration                    |
| -------------------------------- | ---------------------------------- | --------------------------- |
| Status dot pulse (monitoring on) | Indicates live/active state        | 2s loop, ease-in-out        |
| Toast notification slide in      | Confirms an action completed       | 200ms ease-out              |
| Modal backdrop fade              | Focuses attention                  | 150ms ease                  |
| Panel slide in (detail view)     | Contextual without full navigation | 200ms ease-out              |
| Table row highlight on new data  | Shows what changed                 | 300ms fade from brand-light |
| Send progress bar                | Shows async operation in flight    | Real-time, no easing        |
| Skeleton shimmer                 | Communicates content is loading    | 1.5s loop                   |

No bounce. No overshoot. No spring physics. No parallax. No scroll-triggered
animations. This is an operations tool — motion should reduce cognitive load,
not add to it.

---

### 42.10 Naming Conventions in the UI

Consistent vocabulary reduces confusion. These terms are fixed throughout the
product and all customer-facing surfaces. When in doubt, use the plainest
English word a non-technical person would understand.

**Core product terms:**

| Concept                                          | Term used in UI                         | Never say                        |
| ------------------------------------------------ | --------------------------------------- | -------------------------------- |
| A messaging platform (Slack, Telegram, etc.)     | Platform                                | Integration, connector, provider |
| A specific Slack channel or Telegram group       | Channel (or the platform's native word) | Integration, endpoint            |
| A named collection of channels under one company | Partner                                 | Client, customer, account        |
| A message sent to partner channels               | Announcement                            | Blast, broadcast, campaign       |
| A recurring check-in message                     | Reminder                                | Ping, notification, follow-up    |
| An isolated operational context within an org    | Space                                   | Workspace, Team, Project         |
| A person in a Space                              | Member                                  | User                             |

**Actions and states:**

| Concept                                     | Term used in UI                                 | Never say                                            |
| ------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------- |
| Confirmation that a partner acted           | **Confirmation** (noun) / **Confirmed** (state) | Acknowledgment, Ack, Receipt, Read receipt           |
| The token allowing the bot to post          | **Connection**                                  | Token, credential (never surface to non-admin users) |
| A token that has expired or been revoked    | **Connection expired**                          | Token expired, invalid token, auth error             |
| The rendered version per platform           | **Preview**                                     | Variant, payload, format                             |
| Per-channel delivery record                 | **Send history**                                | Delivery log, dispatch log                           |
| Channels that should never receive messages | **Block list**                                  | Suppress, blocklist, exclusion list                  |

**Feature names:**

| Concept                                       | Term used in UI                  | Never say                                 |
| --------------------------------------------- | -------------------------------- | ----------------------------------------- |
| Reading partner messages in channels          | **See partner replies**          | Monitoring, listening, surveillance       |
| A partner message sent to the ops team        | **Partner message**              | Ops alert, monitoring alert               |
| Following up with partner on confirmation     | **Confirmation reminder**        | Ack follow-up, reminder                   |
| AI reading and categorising a partner message | **AI reading** (if shown at all) | Classification, monitoring classification |
| Splitting a long message for platform limits  | **Part 1 of 2**                  | Segment, chunk                            |
| Live channels that receive real sends         | **Live**                         | Production, production environment        |
| Channels used for test sends                  | **Test**                         | Environment, env, staging                 |
| Watching external partner APIs for issues     | **API health checks**            | Endpoint health monitoring, probe         |
| The AI automation feature                     | **Auto-pilot**                   | AI Agent, Agent, Bot, Copilot, Assistant  |
| An Auto-pilot draft waiting for approval      | **Draft from Auto-pilot**        | Agent draft, auto-draft, autonomous send  |
| The developer API via MCP protocol            | **Developer API**                | MCP server, MCP endpoint                  |
| A rule that triggers Auto-pilot               | **Auto-pilot trigger**           | Agent trigger rule, trigger rule          |
| The message template used by Auto-pilot       | **What should it say?** (label)  | Prompt template, system prompt            |

These terms appear in UI copy, error messages, emails, documentation, and the
API. Inconsistency between product and docs is a trust issue — a user who reads
"monitoring" in an email and "Partner replies" in the UI will think they are
two different features.

---

## 44. Internal Admin Panel — Super System Admin

### 44.1 Overview

The internal admin panel is the ChannelOps team's own operations console. It is
entirely separate from the customer-facing product and is never visible to customers.
Its purpose is to let the ChannelOps operations, support, and growth teams manage
the platform without touching code or deploying a new release.

**Who has access:**
- ChannelOps internal team only
- Access controlled by a separate authentication system (not customer auth)
- Every action taken in the admin panel is recorded in an internal audit log
  with actor identity, timestamp, and before/after state
- MFA required for all admin panel users — no exceptions

**Core principle:** Any setting that might need to change in response to business
conditions (trial length, allowances, pricing, feature availability) must be
configurable here. Code changes should be reserved for behaviour changes, not
value changes.

**What is configurable here (no code deploy needed):**
- Plan configuration — seat price, allowances, quotas and credit rates, globally
- Per-org overrides — any allowance for any individual org
- Trial settings — duration, data retention, extension
- Pricing rates — overages, add-on prices, credit issuance
- Feature flags — enable/disable specific features globally or per org
- Org suspension, freeze, deletion
- Support tooling — impersonation, trial reset, org merge

**What is NOT configurable here (requires code):**
- Core dispatch and routing logic
- Webhook signature validation and security primitives
- Database schema migrations
- API versioning and contract changes
- New platform integrations (new Slack/Telegram/etc. connectors)
- New AI trigger source types

---

### 44.2 Plan Configuration

There is one seat plan (ADR 0020, 0029); every customer has every feature. The plan
configuration screen sets the price per seat, the annual discount, the grace days, the
allowances, the credits one send costs and the credit packs. Changes take effect
immediately for all orgs (unless a per-org override exists — overrides always win) and
every change is audited.

```
Admin → Plans → Plan Configuration

  ─── Seats and credits ────────────────────────────────────────────────
  Price per seat (USD per month):   [ set by staff ]
  Annual discount (months free):    [ set by staff ]
  Failed-payment grace:             [ 14 ] days
  Broadcasts per month:             [ allowance ]
  AI classifications per month:     [ allowance ]
  Credits per send (email, SMS, WhatsApp, Line, Viber, AI): [ set by staff ]

  ─── Trial settings (applies to all new signups) ──────────────────────
  Trial duration:               [ 14   ] days
  Post-trial read-only grace:   [ 0    ] days  (0 = immediate lock on expiry)
  Data deletion after expiry:   [ 30   ] days

  [Save plan configuration →]   [Preview diff vs current →]
```

There are no channel, Space or feature limits to configure: the only limits are seats and
credits. "Preview diff" shows exactly what changes before committing — how many orgs are
affected, and which allowances are increasing vs decreasing. A lower allowance never
removes existing customer data.

---

### 44.3 Per-Org Overrides

Any allowance can be overridden for a single org — useful for sales POCs, support
resolutions, and beta testing. Overrides change allowances only; every feature is
already available to every customer.

```
Admin → Orgs → Search: [ acmecorp        ]

  Acme Corp  ·  Seat plan  ·  38 channels  ·  4 members  ·  since Mar 2025
  Owner: alice@acmecorp.com
  Next billing: 1 Dec 2025
  Status: Active

  [View org →]   [Impersonate →]   [Suspend →]   [Delete →]

  ─── Overrides ─────────────────────────────────────────────────────────
  These override the plan defaults for Acme Corp.
  Leave blank to use the plan default.

  Broadcasts per month:         [          ]  ← using plan default
  AI classifications per month: [ 50,000   ]  ← override

  Override reason:  [ POC — expires 31 Dec 2025            ]
  Override expiry:  [ 31 Dec 2025 ▾ ]  (reverts to plan defaults on expiry)

  [Save overrides →]

  ─── Override history ──────────────────────────────────────────────────
  14 Nov 2025  sarah@channelops.io  Set AI classifications override to 50,000
               Reason: "POC — 6-week evaluation"
```

Override expiry: when an override expires, the org reverts to the plan defaults
automatically and is notified by email 7 days before expiry:

```
Subject: Your ChannelOps expanded allowance expires in 7 days

  Your extended AI classification allowance (50,000) expires on 31 Dec 2025.
  After that date you'll return to the plan allowance.
```

---

### 44.4 Trial Management

```
Admin → Orgs → Acme Corp → Trial

  Trial status:     Active
  Started:          1 Nov 2025
  Expires:          15 Nov 2025  (14 days — 1 day remaining)
  Paused days:      2  (WhatsApp Meta approval pending, 2–3 Nov)
  Effective days:   12 of 14 used

  [Extend trial →]   [Reset trial →]   [Convert to paid →]   [End trial now →]

  Extend trial:
    Add [ 7 ] days  ←  extends expiry to 22 Nov 2025
    Reason: [ Customer had WhatsApp delays — fair extension ]
    [Extend →]

  Reset trial:
    Resets trial to 14 days from today. All existing data is preserved.
    Use for: re-evaluation after a failed setup, major product changes, re-engagement.
    [Reset trial →]  (requires reason)
```

**Trial pause (automatic):** The trial clock is automatically paused when an org
is waiting on external approval processes that are outside their control. These
events are tracked and shown to the customer and in the admin panel:

| Pause trigger                               | Auto-resumes when          |
| ------------------------------------------- | -------------------------- |
| WhatsApp Meta business verification pending | Meta approves (or rejects) |
| SMS 10DLC campaign registration pending     | Carrier approves           |
| Custom email domain DNS propagating         | SPF/DKIM verified          |
| Teams IT admin approval pending             | Admin approves or rejects  |

The customer sees: "Your trial clock is paused — WhatsApp approval pending.
Your 14 days start counting again when approved."

The admin panel shows the full pause history per org so support can see exactly
what happened.

---

### 44.5 Pricing & Credits

```
Admin → Orgs → Acme Corp → Billing

  Current plan:   Seat plan (4 seats)
  Billing period: 1 Nov – 30 Nov 2025
  Next charge:    4 seats × price per seat, on 1 Dec 2025

  Overages this period:
    AI overage:      0  ($0.00)

  Actions:
  [Force plan change →]       change plan immediately
  [Gift credits →]            add credits to a wallet (Credit settings, audited)
```

**Force plan change:** Moves the org between `trial` and `seat` immediately. The change takes
effect at once. Used for: emergency changes at customer request and correcting a
plan that was set incorrectly at signup.

---

### 44.6 Feature Flags — Global and Per-Org

Feature flags are the mechanism for controlled rollouts, beta testing, and
per-org custom feature access without code changes.

```
Admin → Feature Flags

  ─── Global flags (affect all orgs) ───────────────────────────────────

  Flag                        Default
  ─────────────────────────────────────────────────────────────────────
  conversational_interface    ON
  mcp_server                  ON
  agent_triggers              ON
  agent_auto_approve          ON
  saml_sso                    ON
  scim_provisioning           ON
  white_label                 OFF   ← not built yet
  byok_anthropic              OFF
  incident_io_trigger         ON    ← new integration
  datadog_trigger             ON    ← new integration
  grafana_trigger             ON    ← new integration

  ─── Beta flags (OFF for all unless per-org override) ──────────────────

  Flag                        Status   Description
  ─────────────────────────────────────────────────────────────────────
  conversational_send_confirm ON       Require confirm screen on all conv. sends
  ai_tone_check_v2            OFF      New tone check model (A/B testing)
  smart_schedule_suggest      BETA     Smart send time recommendation
  cross_space_agent           OFF      Agent can send across Spaces (dev only)
```

**Per-org flag override:**

Any flag can be individually overridden for a single org. Useful for:
- Giving a beta feature to a friendly customer before general release
- Disabling a feature for an org that is misusing it
- Testing a new feature with one real customer before rollout

```
Admin → Orgs → Acme Corp → Feature Flags

  Global default:            ai_tone_check_v2 = OFF
  Org override:              ai_tone_check_v2 = ON   ← set 1 Oct 2025 by james@channelops.io
  Expires:                   31 Dec 2025

  [Remove override →]   [Change expiry →]
```

**Rollout workflow (for new features):**
1. Feature built and tested → flag set to OFF globally
2. Enable for specific beta orgs via per-org override
3. After beta validation → enable globally
4. Gradual rollout by percentage of orgs (using the global flag table)
5. No code deploy needed for steps 2–4

---

### 44.7 Support Tools

#### Org Impersonation

Support can view any customer's account exactly as they see it — same UI, same
data, same permissions. This is the fastest way to reproduce a bug or answer
"why doesn't X work for me?"

```
Admin → Orgs → Acme Corp → [Impersonate →]

  ⚠ You are about to impersonate Acme Corp (alice@acmecorp.com — Org Owner).

  Rules:
  • You will see exactly what Alice sees
  • You CANNOT send announcements, change billing, or delete data
    while impersonating (all send/write actions are blocked)
  • Every page you view is logged in the internal audit trail
  • A visible banner appears at the top of the screen:
    "[ChannelOps Support] Impersonating Acme Corp — Read-only"
  • Session ends automatically after 30 minutes or when you close the tab

  Reason (required): [ Investigating delivery failure — ticket #4821    ]

  [Begin impersonation →]   [Cancel]
```

Impersonation is **read-only** — the support agent can see everything but cannot
take any action that would affect the customer's data or channels. This is
enforced at the API level, not just the UI — all mutating API calls check for the
`impersonation_session` flag and reject with 403.

The customer is NOT notified of impersonation in real time. However, they can
request their impersonation log at any time from Settings → Privacy, which shows
every support session and reason.

#### Org Suspension

Temporarily blocks all sends and API access for an org without deleting data.
Used for: non-payment, abuse, fraud investigation.

```
Admin → Orgs → Acme Corp → [Suspend →]

  Suspending Acme Corp:
  • All outgoing sends are stopped immediately
  • Scheduled announcements are held (not cancelled)
  • Active reminders are paused
  • API access returns 403 for all calls
  • The Owner receives an email: "Your ChannelOps account has been suspended"
    with a link to contact support
  • Team members see: "This account is suspended — contact your administrator"

  Suspension reason (internal, not shown to customer):
  [ Non-payment — invoice 3 months overdue                              ]

  [Suspend →]   [Cancel]
```

Unsuspending: one click from the same screen. All held sends and paused reminders
resume from where they left off. Scheduler picks up queued jobs within 30 seconds.

#### Org Deletion

Permanent, irreversible deletion of all org data. Requires double confirmation.

```
Admin → Orgs → Acme Corp → [Delete →]

  ⚠ PERMANENT DELETION

  This will immediately and permanently delete:
    • All announcements, variants, and delivery logs
    • All channels and platform connections (bots removed from groups)
    • All reminders, acknowledgments, and monitoring data
    • All team members, invites, and audit log entries
    • All billing records (Stripe subscription cancelled)

  This cannot be undone.

  Type the org name to confirm: [ Acme Corp                            ]
  Your admin reason:            [ Customer requested — GDPR Art. 17    ]

  [Delete permanently →]   [Cancel]
```

Deletion is processed asynchronously — the org is flagged `deleting` immediately
(all access blocked), and background jobs remove data from all tables and
remove the bot from connected channels within 1 hour.

---

### 44.8 Cross-Org Analytics (Internal View)

The admin panel provides a read-only analytics dashboard across all orgs — used
by the ChannelOps growth and product teams.

```
Admin → Analytics

  ─── Platform health ───────────────────────────────────────────────────
  Active orgs (paid):          342
  Active orgs (trial):          89
  Trial → paid conversion:     31%  (last 30d)
  Avg trial length before conv: 9.4 days
  Trial churn (expired, no conv): 54 this month

  ─── Feature adoption ──────────────────────────────────────────────────
  Orgs using ack tracking:      61%  of paid orgs
  Orgs using monitoring:        44%  of paid orgs
  Orgs with agent trigger:      12%  of paid orgs (new — growing)
  Orgs using conversational UI: 38%  of paid orgs
  Orgs using MCP server:         8%  of paid orgs

  ─── Revenue ────────────────────────────────────────────────────────────
  MRR:                         $142,300
  Overage revenue:             $4,100/mo
  Churn rate (MRR):             1.8%

  ─── Platform usage ─────────────────────────────────────────────────────
  Announcements sent (30d):    18,492
  Channels across all orgs:    24,310
  Top platforms by channel count:
    Slack: 38%   Telegram: 29%   WhatsApp: 14%   Email: 11%   Other: 8%
```

This view is read-only for all admin panel users — no actions can be taken from
the analytics screen.

---

### 44.9 Internal Audit Log

Every action taken in the admin panel is permanently logged. The internal audit
log is separate from the customer-facing audit log (§16.9) and is never accessible
to customers.

```
Admin → Audit Log

  14 Nov 09:42  sarah@channelops.io    Extended trial for Acme Corp by 7 days
                Reason: "WhatsApp delays — fair extension"
  14 Nov 09:15  james@channelops.io    Impersonated FastCo (read-only, 12 min)
                Reason: "Investigating delivery failure — ticket #4821"
  13 Nov 17:02  sarah@channelops.io    Issued $50 credit to EMEA Partners
                Reason: "Compensation for integration issue"
  13 Nov 16:44  admin@channelops.io    Changed plan allowance: AI classifications per month 10,000 → 20,000
                Before: {ai_classifications: 10000}  After: {ai_classifications: 20000}
  12 Nov 11:00  james@channelops.io    Enabled ai_tone_check_v2 override for Acme Corp
                Expires: 31 Dec 2025   Reason: "POC evaluation"
```

The internal audit log is:
- Append-only (no deletion, even by super admins)
- Retained permanently (not subject to the customer 2-year retention policy)
- Exportable as CSV for compliance review
- Reviewed monthly by the ChannelOps security lead

---

### 44.10 Admin Panel Authentication & Access Control

The admin panel is a separate application on a separate subdomain:
`admin.channelops.io` (not accessible to customers).

| Access control                  | Specification                                                |
| ------------------------------- | ------------------------------------------------------------ |
| Login                           | Separate credential store — not linked to customer auth      |
| MFA                             | Required for all admin panel users — cannot be disabled      |
| Session                         | 4-hour session timeout, re-auth required                     |
| IP allowlist                    | Admin panel only accessible from ChannelOps office IPs + approved VPN |
| Roles                           | Super Admin (full access) / Support (read + impersonate, no billing or delete) / Growth (analytics only) |
| Actions requiring dual approval | Org deletion, waiving overages >$500 |

**Dual approval:** High-impact actions require a second admin to approve before
executing. The requesting admin submits the action with a reason; a second admin
receives a notification and must confirm within 1 hour or the action is auto-declined.

```
james@channelops.io requested: Delete org "Acme Corp"
Reason: "Customer requested — GDPR Art. 17"

[Approve deletion →]   [Decline →]   (expires in 1 hour)
```

---

### 44.11 DB Schema — Internal Admin Panel

```sql
-- Admin panel users (separate from customer users table)
CREATE TABLE admin_users (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email        TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  role         TEXT NOT NULL,  -- 'super_admin' | 'support' | 'growth'
  mfa_enabled  BOOLEAN NOT NULL DEFAULT false,
  last_login   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  deactivated_at TIMESTAMPTZ
);

-- Plan tier configurations were replaced by the seat plan (ADR 0020): price, allowances and credit rates live in
-- system_settings, credit_rates, credit_packs and org_credit_overrides. The plan_configs table was dropped in migration 0092.

-- Per-org overrides
CREATE TABLE org_plan_overrides (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                  UUID NOT NULL REFERENCES orgs(id),
  channel_limit           INT,
  space_limit             INT,
  seat_limit              INT,
  broadcast_limit         INT,
  ai_classification_limit INT,
  agent_trigger_limit     INT,
  feature_overrides       JSONB NOT NULL DEFAULT '{}',
  reason                  TEXT NOT NULL,
  expires_at              TIMESTAMPTZ,
  created_by              UUID NOT NULL REFERENCES admin_users(id),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Trial management
CREATE TABLE trial_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       UUID NOT NULL REFERENCES orgs(id),
  event_type   TEXT NOT NULL,
  -- 'started' | 'extended' | 'paused' | 'resumed' | 'reset' | 'converted' | 'expired'
  days_added   INT,             -- for 'extended'
  pause_reason TEXT,            -- for 'paused': 'whatsapp_pending' | 'sms_10dlc' | etc.
  actor_type   TEXT NOT NULL,   -- 'system' | 'admin'
  actor_id     UUID,            -- admin_users.id if actor_type = 'admin'
  reason       TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Internal audit log (separate from customer audit_log table)
CREATE TABLE admin_audit_log (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id     UUID NOT NULL REFERENCES admin_users(id),
  action       TEXT NOT NULL,
  target_type  TEXT,            -- 'org' | 'plan_config' | 'feature_flag' | 'admin_user'
  target_id    TEXT,
  before_state JSONB,
  after_state  JSONB,
  reason       TEXT,
  ip_address   INET,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Dual-approval queue for high-impact actions
CREATE TABLE admin_approval_queue (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by    UUID NOT NULL REFERENCES admin_users(id),
  action_type     TEXT NOT NULL,   -- 'org_delete' | 'large_overage_waive'
  action_payload  JSONB NOT NULL,  -- the full action to execute if approved
  reason          TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending',
  -- 'pending' | 'approved' | 'declined' | 'expired'
  reviewed_by     UUID REFERENCES admin_users(id),
  reviewed_at     TIMESTAMPTZ,
  expires_at      TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '1 hour',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Impersonation sessions
CREATE TABLE admin_impersonation_sessions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id     UUID NOT NULL REFERENCES admin_users(id),
  org_id       UUID NOT NULL REFERENCES orgs(id),
  impersonated_user_id UUID NOT NULL REFERENCES users(id),
  reason       TEXT NOT NULL,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at     TIMESTAMPTZ,
  pages_viewed JSONB DEFAULT '[]'  -- array of {path, viewed_at} for audit
);
```

**Runtime enforcement:** All customer API routes check for
`request.headers['x-impersonation-session']`. If present:
1. Session is validated (exists, not expired, admin MFA confirmed)
2. Request is processed as read-only — any mutating method (POST/PATCH/PUT/DELETE)
   returns 403 with `{"error": "write_blocked_during_impersonation"}`
3. The page path is appended to `pages_viewed` on the session record

Seat and credit limits are read from settings (`system_settings`, `credit_rates`, `org_credit_overrides`) on every request
that checks them. There are no hardcoded constants for them anywhere in the application code.

---

## 43. AI — Developer API, Auto-pilot & Ask ChannelOps

> **Note:** This section (§43) appears after §44 in this document due to the order
> in which sections were drafted. Logically it belongs between §42 and §44.
> Do not renumber — cross-references throughout the PRD use these numbers.

### 43.1 Overview — Three Capability Layers

> **Language note:** These features use plain-English labels in the customer-facing
> product. The technical terms below (MCP, agent, LLM) are for internal engineering
> use only and must not appear in any UI copy, onboarding email, or help text.
>
> | Technical name | Customer-facing name |
> |---|---|
> | MCP Server | Developer API |
> | Native AI Agent | Auto-pilot |
> | Agent trigger rule | Auto-pilot trigger |
> | Prompt template | "What should it say?" |
> | Conversational UI | Ask ChannelOps |

AI in ChannelOps is structured as three distinct and independently shippable
capability layers. Each layer builds on the previous but can be adopted independently.

```
Layer 1 — Developer API       (Phase 4)
  ChannelOps as a tool source for any external AI agent or workflow.
  Developers call ChannelOps tools via the MCP protocol from their own systems.
  Customer sees: Settings → Developer API → Get API key
  Use case: your internal AI workflow triggers partner comms.

Layer 2 — Auto-pilot          (Phase 4)
  Built-in automation that watches external event sources (PagerDuty, GitHub,
  webhooks) and auto-drafts announcements when triggered.
  Human approves every draft before send — always.
  Customer sees: Settings → Auto-pilot → Set up a trigger
  Use case: P0 alert fires → Auto-pilot drafts an announcement → you tap Approve.

Layer 3 — Ask ChannelOps      (Phase 4)
  Natural language interface inside ChannelOps. Query your data and trigger
  actions by typing plain English. Scoped to your accessible Spaces.
  Customer sees: Search bar with "Ask a question..." placeholder
  Use case: "Which partners haven't confirmed the upgrade yet?" → live breakdown.
```

**Core principle across all layers: AI never sends on your behalf.**
Every Auto-pilot draft lands in your approval queue. Every Ask ChannelOps
send command shows a confirmation screen before anything is dispatched.
You are always the final step. This is shown explicitly in onboarding and
in every Auto-pilot setup screen — operators should never wonder whether
something sent itself.

---

### 43.2 Developer API — ChannelOps as a Tool Source

*(Internal/protocol name: MCP Server. Customer-facing name: Developer API.)*

The Developer API exposes ChannelOps capabilities via the Model Context Protocol
to any MCP-compatible AI agent or workflow: Claude, GPT-4o with tool use, or a
custom internal orchestration layer.

**What this enables:**

An operator's internal AI workflow — running in their own infrastructure — can
control ChannelOps without a human touching the UI. The workflow detects an
incident from Datadog, drafts a message using its own LLM, calls ChannelOps
to create the announcement, and submits it for approval — all in one automated
pipeline.

```
External AI workflow:
  1. Datadog fires P0 alert
  2. Your AI pipeline calls: create_announcement(title, body, Space="Tech Ops")
  3. ChannelOps creates the draft (status: pending_approval)
  4. ChannelOps sends push notification to Space Admin: "Agent draft awaiting approval"
  5. Admin reviews → approves → sends
```

**MCP tools exposed:**

| Tool                  | Parameters                                      | Returns                                              |
| --------------------- | ----------------------------------------------- | ---------------------------------------------------- |
| `list_spaces`         | —                                               | Array of accessible Spaces (name, id, channel count) |
| `list_channels`       | `space_id?`, `filter?` (partner, tag, platform) | Array of channels with status                        |
| `create_announcement` | `title`, `body` (Markdown), `space_id`          | `announcement_id`, `status: draft`                   |
| `submit_for_approval` | `announcement_id`                               | `status: pending_approval`                           |
| `send_announcement`   | `announcement_id`, `channel_ids?`, `send_at?`   | `delivery_job_id`                                    |
| `get_delivery_status` | `announcement_id`                               | Per-channel delivery status, ack counts              |
| `check_ack_progress`  | `announcement_id`                               | Confirmed / pending / no-response breakdown          |
| `add_channel`         | `platform`, `connection_params`                 | `channel_id`, `status`                               |
| `list_announcements`  | `space_id?`, `status?`, `limit`                 | Recent announcements with status                     |

**Authentication:**

MCP connections authenticate via API key, scoped to a specific org and optionally
to a specific Space. An API key for the Tech Operations Space cannot read or
write to the Marketing Space — Spaces isolation is enforced at the API level.

```
Settings → API & Integrations → MCP Server

  MCP endpoint:  mcp.channelops.io/v1  (or your-product.io/v1 for a custom domain)

  API keys:

  ┌── Tech Ops Agent ───────────────────────────────────────────────────────────┐
  │  Key:    co_live_vops_••••••••••••••••••••••••  [Reveal]  [Rotate]        │
  │  Scope:  Tech Operations Space                                        │
  │  Access: create_announcement, submit_for_approval, get_delivery_status     │
  │  Created: 14 Nov 2025 by Alice Chen                                        │
  └────────────────────────────────────────────────────────────────────────────┘

  [+ Create API key →]
```

**MCP tool-call rate limits:**

MCP access is available to every customer. Limits are managed via the admin panel
(§44) and can be adjusted per org without a code deploy.

One set of limits applies to every customer; the calls per minute and per day are settings staff edit in the admin panel.

Every MCP tool call is recorded in the audit log with `actor_type: 'api_key'`
and the key name, so operators can see exactly what their external agents did.

**Published to the MCP server directory:**

ChannelOps is listed on the public MCP server directory so any Claude or
MCP-compatible deployment can discover and install it without custom setup.
The listing includes: tool descriptions, auth instructions, and example prompts.

---

### 43.3 Auto-pilot — Trigger → Draft → Approve → Send

*(Internal name: Native AI Agent. UI label: Auto-pilot.)*

The built-in automation watches configured external sources and creates
announcement drafts when events match defined rules. Every draft requires a
human to approve before anything is sent. It is configured per Space.

**Quick setup — one-click connect for common sources:**

The Auto-pilot setup screen leads with the most common integrations as
single-click starts. No webhook URLs to copy, no JSON to understand:

```
Settings → Auto-pilot → Set up a trigger

  Popular connections:

  [🔴 Connect PagerDuty →]    Paste your API key and go.
  [🔵 Connect incident.io →]  Connect in 30 seconds.
  [🐶 Connect Datadog →]      We'll give you a webhook URL to paste.
  [📊 Connect Grafana →]      We'll give you a webhook URL to paste.
  [🐙 Connect GitHub →]       Pick a repo. Done.
  [⚙ Generic webhook →]       For any other system.

Each connection shows one screen with the minimum required fields.
Sensible defaults are pre-filled — you only change what you need to.
```

**Sensible defaults (pre-filled on first setup):**

| Source          | Default trigger condition        | Default audience                        |
| --------------- | -------------------------------- | --------------------------------------- |
| PagerDuty       | P0 and P1 incidents              | All channels in current Space           |
| incident.io     | Critical and High severity       | Channels matching affected_services tag |
| Datadog         | Alert rule fired                 | All channels in current Space           |
| Grafana         | Alert rule fired                 | All channels in current Space           |
| GitHub Releases | Any new release on selected repo | All channels in current Space           |

The operator can narrow the audience or adjust severity thresholds after
connecting — but the defaults work for the majority of use cases and let
the operator see a draft appear without any further configuration.

**The built-in agent monitors configured external sources and auto-creates
announcement drafts when events match defined rules. It is configured per Space.**

**Trigger sources (Phase 4 v1):**

| Source              | Trigger condition                                            | Who uses it                          | Required credential                        |
| ------------------- | ------------------------------------------------------------ | ------------------------------------ | ------------------------------------------ |
| **PagerDuty**       | Incident created at severity P0/P1 (configurable)            | On-call engineering teams            | PagerDuty API key                          |
| **incident.io**     | Incident declared at severity level; uses incident's `affected_services` and `severity` fields to scope channels and urgency | Incident management teams            | incident.io API key                        |
| **Datadog**         | Monitor alert or composite alert triggered (threshold, anomaly, forecast) | Infrastructure / SRE teams           | Datadog webhook URL → ChannelOps           |
| **Grafana**         | Alert rule fired from any Grafana data source                | DevOps / infrastructure teams        | Grafana webhook contact point → ChannelOps |
| **GitHub Releases** | New release tag published on a configured repo               | Developer tools / API platform teams | GitHub fine-grained token (read releases)  |
| **Generic webhook** | Any POST to a ChannelOps-issued webhook URL                  | Any system not listed above          | Webhook secret (HMAC-SHA256 signature)     |

**incident.io integration detail:**
incident.io payloads include structured fields (`severity`, `name`, `affected_services`,
`incident_url`) that the agent prompt template can reference directly:

```
Draft prompt template (incident.io):

Write a partner-facing incident announcement for this incident.io event.

Incident: {{name}}
Severity: {{severity}}   (Critical / High / Medium / Low)
Affected services: {{affected_services}}
Incident page: {{incident_url}}

Keep it under 200 words. Be factual. State what is affected and that we are
investigating. Do not speculate on cause. Include the incident page link for
status updates. Use Markdown formatting.
```

The `affected_services` field maps naturally to ChannelOps channel tags —
if an incident affects "payment-gateway", the trigger rule can filter to
channels tagged `payments` automatically.

**Datadog / Grafana integration detail:**
Both send via webhook to a ChannelOps-issued URL. The generic webhook trigger
handles both, but Datadog and Grafana each appear as named sources in the UI
with pre-built prompt templates that understand their payload structures
(`alert_title`, `alert_body`, `dashboard_url` for Grafana; `event_title`,
`alert_metric`, `alert_priority` for Datadog).

**Generic webhook** is the escape hatch for any other system: Opsgenie, New Relic,
custom scripts, Jira status changes, internal tooling. The operator posts a JSON
payload; the agent uses a configured prompt template and `{{field}}` interpolation
to turn it into a draft.

**Configuring an agent rule:**

```
Settings → Agent → [+ New trigger]

  Space:           [ Tech Operations ▾ ]

  Trigger source:  ● PagerDuty
                   ○ incident.io
                   ○ Datadog
                   ○ Grafana
                   ○ GitHub Releases
                   ○ Generic webhook

  ─── PagerDuty ────────────────────────────────────────
  API key:         [ ••••••••••••••••  ]  [Test connection →]
  Service:         [ All services ▾ ]
  Trigger on:      [✓] P0   [✓] P1   [ ] P2   [ ] P3
  ──────────────────────────────────────────────────────

  (Other sources show a similar configuration panel specific to their
   payload structure and filter options. incident.io shows severity +
   affected_services filter. Datadog shows priority + monitor tags.
   Grafana shows alert rule labels. GitHub shows repo + release tag pattern.
   Generic webhook shows the ChannelOps-issued URL + HMAC secret.)

  Draft prompt template:
  ┌────────────────────────────────────────────────────────────────────┐
  │ Write a partner-facing incident announcement for this PagerDuty    │
  │ alert. Keep it under 300 words. Be factual. Do not speculate on   │
  │ cause. State what is affected, what we are doing, and that we      │
  │ will follow up when resolved. Use Markdown formatting.             │
  │                                                                    │
  │ Alert data: {{alert_title}} — {{alert_summary}} — Severity: {{severity}} │
  └────────────────────────────────────────────────────────────────────┘

  Target channels:  ○ All channels in Space
                    ● Tagged channels: [partners ×] [+ add tag]

  Approval required: ● Yes — notify [Alice Chen ▾] on draft creation
                     ○ No  (not recommended for partner-facing sends)

  [Save trigger →]
```

**What happens when a trigger fires:**

```
1. PagerDuty fires P0 → ChannelOps agent receives the webhook
2. Agent calls Claude claude-sonnet-4-6 with the prompt template + alert data
3. Draft is created in Tech Operations Space (status: pending_approval)
   Title: "[Agent] Payment gateway P0 — 14 Nov 09:38"
   Body: [Claude-rendered Markdown]
4. Alice Chen receives:
   → Push notification (mobile app): "Agent draft awaiting your approval"
   → Email (if push not read in 5 min): same message with [Review & approve →] link
5. Alice opens the draft, reviews, edits if needed, approves
6. Announcement sends to 18 partner channels
7. Total time from P0 alert to partner notification: typically under 3 minutes
```

**Agent draft in the UI:**

Agent-created drafts are visually distinguished from human drafts:

```
Announcements → Tech Operations

  ⚡ [Agent draft]  Payment gateway P0 — 14 Nov 09:38      PENDING APPROVAL
     Created by: PagerDuty agent · 9:38am · 18 channels
     [Review & approve →]

     Maintenance window v4.2                                APPROVED
     Sent 13 Nov 09:00 · 18 channels · 94% ack
```

Operators can always see which drafts came from the agent vs a human. The
distinction is in the audit log and on every draft card.

**Agent never sends without approval.** If the Space has approval mode off
(small trusted teams), a Space Admin can configure the agent to self-approve —
but this is a deliberate opt-in with a confirmation screen:

```
  ⚠ Auto-approve agent drafts

  This allows the agent to send directly to partner channels without human review.
  Use only if you have tested the draft quality thoroughly and trust the trigger.

  Type "I understand" to enable:  [              ]
  [Enable auto-approve]
```

---

### 43.4 Conversational Interface — Ask ChannelOps

A natural language interface inside the ChannelOps dashboard. Operators type
questions or commands; the system queries its own data and responds in plain
language, optionally with action buttons.

**Where it appears:**

A persistent input at the top of every page (like a global search bar, but for
intent rather than just lookup). Keyboard shortcut: `Cmd+K` / `Ctrl+K`.

```
┌── Ask ChannelOps ────────────────────────────────────────────────────────────┐
│  [Which partners haven't acked the v4.2 upgrade?                         ]  │
└──────────────────────────────────────────────────────────────────────────────┘
```

**Example interactions:**

```
Operator: "Which partners haven't acked the v4.2 upgrade?"

Agent:  3 partners have not responded to "Product update v4.2" (sent 13 Nov):
          • FastCo (last seen: 6 days ago)
          • EMEA Partners (last Telegram activity: 11 days ago)
          • Southeast Asia Group (never responded to any of the last 3 announcements)

        The deadline is 20 Nov — 6 days remaining.
        [Send follow-up to these 3 →]   [View ack dashboard →]
```

```
Operator: "Send yesterday's maintenance window announcement to APAC channels only"

Agent:  I found "Maintenance window — 14 Nov" (sent yesterday to 18 channels).

        Sending to APAC-tagged channels only:
          Acme APAC Telegram (4 channels)
          APAC Partners WhatsApp

        [Confirm send to 5 channels →]   [Edit before sending →]   [Cancel]
```

```
Operator: "How many announcements did we send last month?"

Agent:  November 2025:
          14 announcements sent
          847 partner notifications delivered  (99.3% delivery rate)
          Average ack rate: 87%
          Fastest ack: Operations TG — 1h 44m average
          Slowest: EMEA Email — 22h 30m average

        [View full November report →]
```

```
Operator: "Create a draft about the scheduled maintenance on Sunday at 2am UTC"

Agent:  Here's a draft based on your request:

        Title: Scheduled Maintenance — Sunday 17 Nov, 02:00 UTC

        We have scheduled maintenance this Sunday, 17 November 2025, from
        02:00–04:00 UTC. Services may be briefly unavailable during this window.
        We will post an update when maintenance is complete.

        [Edit draft →]   [Test send →]   [Submit for approval →]
```

**Scope and safety:**

- The conversational interface only operates within the operator's accessible Spaces.
  A Space Operator cannot query or send to channels outside their Space.
- Send commands always show a confirmation screen with the exact channel list before executing.
- The agent cannot modify settings, billing, team membership, or platform connections.
  It is read-query + announcement-actions only.
- All conversational actions are logged in the audit log as `actor_type: 'conversational_ui'`
  with the operator's user ID and the full natural language query recorded.

**Underlying implementation:**

- Claude claude-sonnet-4-6 with function-calling against the ChannelOps internal REST API
- Functions available to the model: same as MCP tools plus read-only analytics queries
- Context window includes: current Space, current user role, last 30 announcements metadata
  (not full bodies — for privacy and token efficiency)
- Responses are streamed for perceived speed
- Failed function calls (e.g., no matching announcements) return a plain language
  "I couldn't find..." response, never a raw error

---

### 43.5 AI-Assisted Composition — Expanded

Announcement drafting with AI already exists ("AI Write", and the optional "Improve ✦" per platform). In
Phase 4 this is expanded with active assistance during composition:

**Tone & completeness checks (shown after drafting, before test send):**

```
AI review  ─────────────────────────────────────────────────────────────────────

  ✓ Formatting looks correct for all 3 platforms
  ✓ Length is within all platform limits

  ⚠ Suggestions:

  1. You've mentioned an upgrade is required but haven't included a link to
     upgrade instructions. Consider adding one — announcements with docs links
     have 34% higher ack rates in your account.
     [Add link →]

  2. The opening sentence is direct but may read as alarming to some partners
     ("Critical action required immediately"). Consider softening if this is
     not an emergency.
     [Revise opening →]   [Keep as-is]

  3. No deadline mentioned. For action-required announcements, a deadline
     significantly improves ack rates.
     [Add deadline →]
```

Suggestions are non-blocking — operator can dismiss any of them. They are
generated by Claude comparing the draft against patterns in the operator's
own delivery and ack history (high-ack announcements vs low-ack ones).

**Smart scheduling suggestion:**

```
  Best time to send based on your partners' past engagement:

  Recommended: Tuesday or Wednesday, 09:00–10:00 partner local time
  Reason: 78% of your acks arrive within 4 hours of morning sends.
          Evening sends average 22 hours to first ack.

  [Use recommended time →]   [Set my own time →]
```

---

### 43.6 Privacy & Data Handling for AI Features

**What is sent to Claude:**
- Announcement source text (Markdown — the content the operator wrote)
- Agent prompt templates (operator-authored)
- PagerDuty/GitHub payloads for agent drafts (external event data)
- Conversational queries (operator-typed text)
- Anonymised historical analytics for smart suggestions (counts and rates, not partner names)

**What is never sent to Claude:**
- Partner phone numbers, email addresses, or identifiers
- Full delivery logs with recipient details
- Message content from monitored channels (classified locally, not sent to API)
- Billing information

**Data retention:**
Anthropic's standard API terms apply. Prompts are not used to train models.
BYOK (Bring Your Own Key, available to every customer) routes all Claude
calls through the customer's own Anthropic account, ensuring complete data sovereignty.

**EU data residency:**
For customers requiring EU data residency, all Claude API calls are routed
through Anthropic's EU API endpoint when available. This is configurable
at org level (Settings → Security → Data residency).

---

### 43.7 AI Pricing — Available to Every Customer

AI is not a premium gate. Every customer gets access to all AI capabilities. The
only limits are seats and credits (ADR 0020, 0029). This applies to composition,
conversational interface, MCP server, and agent triggers.

All limits are managed via the internal admin panel (§44) and can be
adjusted without a code deployment.

| Feature                        | Free Trial | Every customer |
| ------------------------------ | ---------- | -------------- |
| AI composition + Improve ✦     | ✓          | ✓              |
| AI-assisted composition checks | ✓          | ✓              |
| Conversational interface       | ✓          | ✓              |
| MCP Server access              | —          | ✓              |
| Agent trigger rules            | —          | ✓ (no rule limit) |
| Auto-approve on agent drafts   | —          | ✓ (explicit confirmation) |
| BYOK (own Anthropic key)       | —          | Not built yet; planned for every customer |

**Auto-approve** sends to real partner channels without human review. This is a
significant trust escalation, so enabling it requires explicit confirmation by a
Space Admin.

**AI classification quota** (used by Improve ✦, composition checks, monitoring
classification, and agent draft generation) is governed by the existing
classification limits in the pricing table (§14.1). Agent drafts consume
approximately 1–2 classification units each. The usage dashboard shows the
breakdown by category: formatting / composition / monitoring / agent drafts.

Agent drafts count against the AI classification quota (each draft = ~1,000 tokens
≈ 1–2 classifications). The usage dashboard shows agent drafts separately from
monitoring classifications so operators can see where quota is going.

---

### 43.8 DB Schema — AI Agent & Conversational

```sql
-- Agent trigger configurations (one row per trigger rule per Space)
CREATE TABLE agent_triggers (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           UUID NOT NULL REFERENCES orgs(id),
  space_id         UUID NOT NULL REFERENCES spaces(id),
  source           TEXT NOT NULL,
  -- 'pagerduty' | 'incident_io' | 'datadog' | 'grafana' | 'github_releases' | 'webhook'
  name             TEXT NOT NULL,
  config           JSONB NOT NULL,  -- source-specific credentials + filter rules
  prompt_template  TEXT NOT NULL,
  target_mode      TEXT NOT NULL DEFAULT 'all_channels',
                   -- 'all_channels' | 'tagged' | 'specific'
  target_filter    JSONB,           -- tag list or channel IDs when not all_channels
  auto_approve     BOOLEAN NOT NULL DEFAULT false,
  approver_id      UUID REFERENCES users(id),
  status           TEXT NOT NULL DEFAULT 'active',  -- 'active' | 'paused' | 'deleted'
  created_by       UUID NOT NULL REFERENCES users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Agent trigger fire log (one row per trigger event)
CREATE TABLE agent_trigger_events (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_id       UUID NOT NULL REFERENCES agent_triggers(id),
  org_id           UUID NOT NULL REFERENCES orgs(id),
  space_id         UUID NOT NULL REFERENCES spaces(id),
  source_event_id  TEXT,           -- PagerDuty incident ID, GitHub release ID, etc.
  source_payload   JSONB,          -- raw payload received
  announcement_id  UUID REFERENCES announcements(id),  -- draft created (if successful)
  status           TEXT NOT NULL,  -- 'draft_created' | 'auto_approved' | 'failed'
  error            TEXT,
  fired_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Conversational UI query log (for audit + model improvement)
CREATE TABLE conversational_queries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          UUID NOT NULL REFERENCES orgs(id),
  space_id        UUID REFERENCES spaces(id),
  user_id         UUID NOT NULL REFERENCES users(id),
  query           TEXT NOT NULL,
  intent          TEXT,            -- parsed intent: 'query_ack' | 'create_draft' | 'send' | etc.
  actions_taken   JSONB,           -- list of API calls made to fulfil the query
  response_ms     INT,             -- latency
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- MCP API keys
CREATE TABLE api_keys (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       UUID NOT NULL REFERENCES orgs(id),
  space_id     UUID REFERENCES spaces(id),  -- NULL = org-wide access
  name         TEXT NOT NULL,
  key_hash     TEXT NOT NULL UNIQUE,        -- bcrypt hash of the actual key
  key_prefix   TEXT NOT NULL,              -- first 8 chars for display (co_live_xxxx)
  scopes       TEXT[] NOT NULL,            -- ['create_announcement', 'send_announcement', ...]
  last_used_at TIMESTAMPTZ,
  created_by   UUID NOT NULL REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at   TIMESTAMPTZ
);
```

---

## 45. UX Standards — Plain Language, Navigation, and Default States

This section is the authoritative reference for how the product looks, sounds,
and behaves for non-technical users. Every engineer, designer, and PM must
treat these as requirements, not guidelines.

---

### 45.1 Design Principles — Quick Reference

The full UI Design Principles are in **§4**. This is the one-line version for
day-to-day decision-making:

1. **Show value first.** Demo works before any setup. (§4 P1)
2. **First value in 3 minutes.** Connect → write → send. Nothing else required. (§4 P2)
3. **Defaults do the right thing.** Confirm, don't configure. (§4 P3)
4. **One action at a time.** Never show two decisions at once. (§4 P4)
5. **Zero technical knowledge required.** If it needs a help article, fix the design. (§4 P5)
6. **Plain language everywhere.** If a word needs defining, change the word. (§4 P6)
7. **Never leave the user stuck.** Every error has one clear next action. (§4 P7)
8. **Be honest about what the bot does.** Monitoring is always disclosed. (§4 P8)
9. **Answer partner questions before they are asked.** Recipient kit auto-generated. (§4 P9)
10. **Speak the user's vocabulary.** "Group" for WhatsApp, "channel" for Slack. (§4 P10)

---

### 45.2 Navigation Structure

The primary navigation uses five items. No icons without labels. No badges
that accumulate indefinitely. Terms are chosen for what the user is trying
to do, not what the system is doing internally.

```
Top nav:  [Tech Operations ▾]                    [+ New announcement]

Left nav:
  Send           ← compose and send a new announcement
  Sent           ← history of what was sent and who confirmed
  Partners       ← channels, groups, and connection status
  Conversations  ← partner messages routed to your team
  Analytics      ← delivery rates, confirmation rates, reach
  Settings       ← everything else
```

**Never say:** Announcements (nav), Delivery log, Monitoring, Ack, Dispatch,
Broadcast, Variants, Environment.

**"Conversations" not "Monitoring alerts":** The left nav item for incoming
partner messages is "Conversations" — the most natural word for what it is.
Only use "Partner replies" in Settings where the feature is configured.

---

### 45.3 Plain-Language Error Messages

Every error message must:
1. State what happened in one sentence (no jargon)
2. Tell the user what to do next
3. Provide a link or button that takes them there

| Internal error               | Customer-facing message                                      |
| ---------------------------- | ------------------------------------------------------------ |
| `OAUTH_TOKEN_EXPIRED`        | "Your Slack connection expired. [Reconnect Slack →]"         |
| `TELEGRAM_BOT_NOT_ADMIN`     | "The bot needs admin access in this Telegram group. [How to fix →]" |
| `WHATSAPP_TEMPLATE_REJECTED` | "WhatsApp didn't approve your message template. We've been notified and will follow up within 24 hours." |
| `RATE_LIMIT_EXCEEDED`        | "You've hit the sending limit for this period. Your next send is available [time]. [View plan →]" |
| `WEBHOOK_SIGNATURE_INVALID`  | "We couldn't verify this request — the secret may have changed. [Regenerate webhook secret →]" |
| `AI_QUOTA_EXHAUSTED`         | "Not enough AI credits. Your message has been saved and is formatted without AI — you can send it as it is, or add credits to use Improve ✦." |
| `ANNOUNCEMENT_EXPIRED`       | "This announcement missed its scheduled time. [Reschedule →] or [Delete]" |

Never show stack traces, HTTP status codes, or internal IDs in customer-facing
error messages. Log them internally only.

---

### 45.4 Default States — What the User Sees Before They Have Data

Every screen has a designed empty state. "Nothing here yet" with no further
context is never acceptable.

| Screen                      | Empty state copy                                             | Primary CTA                      |
| --------------------------- | ------------------------------------------------------------ | -------------------------------- |
| Sent (no announcements)     | "Nothing sent yet. When you send your first announcement, it'll appear here." | [Send your first announcement →] |
| Partners (no channels)      | "No channels connected. Connect your first channel to start sending." | [Connect a channel →]            |
| Conversations (no messages) | "No partner messages yet. Turn on 'See partner replies' for a channel to start seeing what partners say." | [Choose a channel →]             |
| Analytics (no sends)        | "Analytics appear after your first send. Send a test to get started." | [Send a test →]                  |
| Auto-pilot (no triggers)    | "Auto-pilot drafts announcements when something happens — like a PagerDuty alert. Set up your first trigger." | [Set up Auto-pilot →]            |
| Team (no teammates)         | "You're the only one here. Invite a teammate to share the work." | [Invite someone →]               |

Tags, partner filters, and audience selectors that have no data are shown as
greyed-out placeholders with "No tags yet" / "No partners yet" — not as empty
dropdowns that look broken. The operator can still send; the filter is just
not applicable yet.

---

### 45.5 Feature Discovery — How New Capabilities Surface

Features are not hidden in settings until the user finds them. They surface
at the moment they're relevant, via:

1. **Inline nudges** — appear at the right moment in the workflow, one time only.
   Example: "Want to know who confirms this?" after the first send.

2. **Post-action prompts** — shown on completion screens.
   Example: "Want to track who confirms?" after every send for the first 5 sends.

3. **Empty-state CTAs** — the empty state is the discovery mechanism.
   Example: "No partner replies yet. [Turn on partner replies for a channel →]"

4. **Progressive settings reveal** — advanced settings are collapsed by default,
   revealed by a "[+ Advanced options]" link. They are never hidden from the user;
   they are just not in the way.

**Features that are NEVER surfaced to non-technical users in the primary flow:**
- API health checks (surfaced only under Settings → "For technical teams")
- Developer API / MCP (surfaced only under Settings → "For developers")
- Webhook configuration (same)
- Database schema / data export (same)

These live in a "Technical" subsection of Settings, clearly labelled.

---

### 45.6 Complete Language Guide

This extends §42.10. Every term below is a binding product decision. Engineering,
design, support, and docs must use the same words.

**States and statuses:**

| State                    | Customer-facing label             | Never say                                                    |
| ------------------------ | --------------------------------- | ------------------------------------------------------------ |
| `draft`                  | Draft                             | Unpublished, pending                                         |
| `pending_approval`       | Waiting for approval              | Queued, pending                                              |
| `approved` / `scheduled` | Scheduled for [date]              | Approved                                                     |
| `sending`                | Sending now                       | Dispatching, broadcasting                                    |
| `sent`                   | Sent                              | Delivered (implies receipt confirmation we don't always have) |
| `failed`                 | Some channels didn't receive this | Failed delivery                                              |
| `cancelled`              | Cancelled                         | Voided, aborted                                              |
| `paused` (reminder)      | Paused                            | Suspended, inactive                                          |

**Channel states:**

| State              | Customer-facing label       | Never say                          |
| ------------------ | --------------------------- | ---------------------------------- |
| `connected`        | Connected                   | Active, live                       |
| `disconnected`     | Connection expired          | Token expired, deauthorized        |
| `pending_approval` | Waiting for workspace admin | Pending                            |
| `test`             | Test channel                | Sandbox, staging, environment=test |
| `production`       | Live channel                | Production, environment=production |

**AI and automation:**

| Internal term      | Customer-facing label        |
| ------------------ | ---------------------------- |
| MCP Server         | Developer API                |
| Native AI Agent    | Auto-pilot                   |
| Agent trigger rule | Auto-pilot trigger           |
| Prompt template    | "What should it say?"        |
| AI classification  | AI reading (if shown at all) |
| Conversational UI  | Ask ChannelOps               |
| LLM / model        | (never shown to customers)   |

**Confirmation tracking:**

| Internal term        | Customer-facing label |
| -------------------- | --------------------- |
| Acknowledgment / Ack | Confirmation          |
| Acknowledge          | Confirm               |
| Ack tracking         | Confirmation tracking |
| Ack follow-up        | Confirmation reminder |
| Unacknowledged       | Hasn't confirmed yet  |

---

### 45.7 Keyboard and Accessibility Standards

- All interactive elements reachable by Tab
- Focus ring visible on all interactive elements (2px, `ring-blue-500`)
- All icons have `aria-label` or adjacent visible text
- Error messages associated with their input via `aria-describedby`
- No colour-only status indicators — every status also has a text label
- Minimum contrast ratio: 4.5:1 for body text, 3:1 for large text (WCAG AA)
- Modals trap focus and return it to the trigger element on close

---

### 45.8 Responsive Behaviour

ChannelOps is used on laptops and large monitors. Mobile is a secondary
use case (approvals, quick checks). The breakpoints:

| Breakpoint  | Layout                                                       |
| ----------- | ------------------------------------------------------------ |
| ≥ 1280px    | Full sidebar + content                                       |
| 1024–1279px | Collapsed sidebar (icons only, labels on hover)              |
| 768–1023px  | Off-canvas sidebar (hamburger)                               |
| < 768px     | Mobile layout — composer and approval actions fully usable; analytics and channel setup degraded |

Mobile-first for: approval actions, confirmation tracking progress view,
notification handling. Mobile-degraded for: channel setup, Auto-pilot
configuration, Developer API, API health checks.

---

## 46. Design References & Inspiration

This section documents the products, frameworks, and writing that shaped
ChannelOps' design decisions. It exists so that designers, engineers, and
new team members know the intended feel of the product — and have a starting
point for visual design work that has not yet been done.

---

### 46.1 Product Inspiration — Interaction and UX Patterns

These products were studied for specific patterns. We are not cloning any of
them. We are borrowing the idea that works, applied to our context.

**Linear** — overall product feel
The closest single reference for how ChannelOps should feel. Linear is a
project management tool but its design philosophy is identical to what we want:
fast, minimal, defaults that work, no onboarding friction, power features
discoverable rather than upfront. Study Linear's keyboard navigation, its
empty states, its command palette, and how it handles transitions between
list and detail views.
→ Reference: linear.app

**Stripe** — settings, API keys, and test/live mode
Stripe's dashboard is the gold standard for a product used by both technical
and non-technical users. Specifically: the test/live toggle (we adopted this
as "Test channel / Live channel"), the API keys management screen, and the
way error messages always include a documentation link. Stripe proves that
a developer-facing product can still be beautiful and usable by a first-time
user.
→ Reference: dashboard.stripe.com

**Intercom** — conversations and inbound message routing
Our "Conversations" view (partner messages routed to the team) is conceptually
similar to Intercom's inbox. Study how Intercom handles unread/read state,
assignment, conversation threading, and the sidebar between conversation list
and conversation detail. We are not replicating the full Intercom inbox — just
the structural pattern.
→ Reference: app.intercom.com/inbox

**Slack** — channel list and workspace context
The Slack sidebar pattern — channel list on the left, current context always
named at the top — is what informed the Space name in the header requirement
(§21.1a). Users who live in Slack already understand this pattern intuitively.
We use it because they already trust it.
→ Reference: slack.com (any workspace)

**Figma** — demo before signup, live collaborative preview
Figma was the first major SaaS to let you fully experience the product before
creating an account. Our demo mode (§8.5) follows this exactly: the full
composer with live previews is available on the marketing site before any
signup. Figma also proved that "your work is always saved" reduces anxiety
and increases willingness to experiment.
→ Reference: figma.com (open any community file without logging in)

**Loom** — onboarding speed and first-value moment
Loom's onboarding is studied for one reason: they get users to record their
first video in under 90 seconds. The "first value in 3 minutes" principle
(§4 P2) was directly informed by Loom's relentless focus on removing every
step between signup and the moment the product works.
→ Reference: loom.com/onboarding

**Zapier** — connection flows and one-click OAuth
Zapier has connected more third-party services than any other product. Their
OAuth connection screens — simple, consistent, clearly showing what permissions
are requested and why — are the reference for our platform connection flows
(§5 per-platform setup). Every platform connect in ChannelOps should feel as
clean as a Zapier connection.
→ Reference: zapier.com/app/editor (any Zap with an OAuth step)

**Basecamp / HEY** — calm design and writing style
Basecamp's "Getting Real" and "Shape Up" methodologies directly shaped our
engineering philosophy (do less, do it right, no premature abstractions).
HEY (their email product) is the reference for plain-language copy: every
word earns its place, no jargon, UI copy that reads like a person wrote it.
When in doubt about how to phrase a label or error message, ask: "would
Basecamp write it this way?"
→ Reference: basecamp.com, hey.com, basecamp.com/books/getting-real

**GitHub** — naming features after what they do
GitHub renamed "CI/CD pipeline" to "Actions" — and suddenly millions of
developers understood it. This influenced our naming decisions: "Auto-pilot"
not "AI Agent," "Developer API" not "MCP Server," "See partner replies" not
"monitoring." GitHub proves that the right name removes the need for a help
article.
→ Reference: github.com/features/actions

---

### 46.2 Visual Design Starting Points

This section covers visual design — typography, colour, spacing, component
library. The PRD does not mandate a final visual design; that work is for
the design phase. These are starting points, not decisions.

**Component library — recommended starting point: shadcn/ui**

shadcn/ui (built on Radix UI primitives + Tailwind CSS) is the recommended
component library. Reasons:
- Components are copied into the project (not a dependency), so they are
  fully customisable without fighting a library
- Built on Radix UI: accessibility is handled correctly by default (focus
  management, ARIA, keyboard navigation — see §45.7)
- Tailwind CSS alignment: consistent with the styling system throughout
- Growing ecosystem: most ChannelOps UI patterns (data tables, comboboxes,
  command palette, toasts, sheets) have a shadcn/ui component that is
  production-ready
→ Reference: ui.shadcn.com

**Visual inspiration — dashboard and data tables: Linear**
Linear's list views — announcement history, channel list, partner list —
are the visual reference. Key characteristics: generous whitespace, subtle
row hover states, status dots (●●●●○) rather than full badges for compact
display, right-aligned metadata (dates, counts), keyboard-navigable rows.

**Visual inspiration — settings pages: Vercel**
Vercel's settings UI (vercel.com/dashboard → project → settings) is the
reference for ChannelOps settings pages. Clean section headers, clear input
labels above fields (not placeholder-as-label), save buttons at the bottom
of each section (not a global save), destructive actions separated at the
bottom with red text.
→ Reference: vercel.com/dashboard (any project → Settings)

**Visual inspiration — onboarding and empty states: Notion**
Notion's onboarding and empty states are friendly without being patronising.
The empty state illustrations are minimal (not cartoon characters), copy is
direct, and the CTA is always one button. This is the reference for our
empty states (§45.4).
→ Reference: notion.so (new workspace, before any pages are created)

**Visual inspiration — pricing page: Vercel / Linear**
Both use a clean card layout. The most important number (price)
is large. Feature lists use simple checkmarks, not long prose. Unlike them, ChannelOps has one plan
and no "Contact us" column (ADR 0029). Matching §14.1 — the public pricing
card shows the seat price, the annual discount and the allowances.

**Colour palette — implemented**

The visual identity has been decided and implemented. Do not revisit without
a concrete product reason.

Light mode (primary — used across the product and landing page):

```
Background        #F7F6F3   warm off-white canvas
Surface           #FFFFFF   card and panel background
Surface subtle    #F0EEE9   secondary surface, sidebar bg
Border            #E0DDD7   default border
Border strong     #C8C4BE   emphasis border, input outlines
Ink               #0F0E0C   primary text
Ink medium        #3D3B38   secondary headings
Text secondary    #6B6560   helper text, labels
Text disabled     #A09A93   placeholders, muted
Accent            #C84000   burnt orange — brand, CTAs, links
Accent light      #FEF0E7   accent tint (badge backgrounds etc.)
Success           #15803D   delivery confirmed, ack received
Success light     #DCFCE7   success tint
Warning           #B45309   caution states
Warning light     #FEF3C7   warning tint
```

Dark showcase tokens (used within animated product scenes on the landing page,
not as a site-wide dark mode):

```
Dark background   #0D0B09
Dark surface 1    #1C1914
Dark surface 2    #252118
Dark border       rgba(255,255,255,0.09)
Dark border 2     rgba(255,255,255,0.14)
Dark text         #F5F1EB
Dark text sub     rgba(245,241,235,0.52)
Dark text dis     rgba(245,241,235,0.27)
Copper (motion)   #D4700A   animated delivery dots
```

**Typography — implemented**

- Display / section headings: **Fraunces** (Google Fonts, serif) — adds editorial
  weight to hero headlines and section titles
- All UI text: **Inter** (Google Fonts, sans-serif) — navigation, body, labels,
  buttons
- Monospace: system monospace — used only for code snippets; no custom font loaded

**Logo — implemented**

A geometric C mark in `#C84000`. Two interlocking hexagonal pieces with a
diagonal divide — the top piece forms the upper arm and spine, the bottom
piece mirrors it. All outer corners chamfered at 45°. Used at three sizes:

```
sm  22px mark  14px wordmark
md  26px mark  16px wordmark  (default)
lg  30px mark  19px wordmark
```

On dark backgrounds: `markColor="rgba(255,255,255,0.6)"` (footer).
The mark and wordmark are always rendered together as `<Wordmark/>` in the UI.

---

### 46.3 Writing and Frameworks That Shaped the Principles

These books and essays are recommended reading for any product or engineering
team member joining the ChannelOps project. They explain the "why" behind
decisions that might otherwise seem opinionated without justification.

**"Getting Real" — Basecamp (free online)**
The single most relevant read. Covers: build less, do it right, defaults over
configuration, ship early, avoid speculative features. Every chapter maps to
a decision in this PRD.
→ basecamp.com/books/getting-real

**"Shape Up" — Basecamp (free online)**
Product process companion to Getting Real. Relevant for how ChannelOps should
be built in phases: fixed time, variable scope, no backlogs. The Phase 1–5
roadmap in §17 was shaped by this thinking.
→ basecamp.com/shapeup

**Jakob Nielsen's 10 Usability Heuristics**
The academic foundation behind Principles 6, 7, and 8 in §4. Specifically:
"Visibility of system status," "Error prevention," "Help users recognise,
diagnose, and recover from errors," and "Match between system and the real world."
Required reading before designing any error message or status indicator.
→ nngroup.com/articles/ten-usability-heuristics

**"Jobs To Be Done" — Clayton Christensen**
The framing behind why ChannelOps features are described as tasks the user
is trying to accomplish, not as system capabilities. "People don't want a
quarter-inch drill; they want a quarter-inch hole." Applied here: operators
don't want an announcement tool; they want their partners to take action.
→ Summarised in: "Competing Against Luck" (Christensen, 2016)

**Stripe's API Design Principles (public blog)**
The reference for the Developer API (§43.2) design: consistent naming,
predictable error codes, human-readable error messages in the response body,
idempotency keys, versioned endpoints. When designing any ChannelOps API
surface, ask: "would this feel at home in the Stripe API?"
→ stripe.com/blog/payment-api-design

---

### 46.4 What Has Not Been Designed Yet

The following remain as design-phase deliverables:

- Visual mockups or wireframes for inner app screens
- Icon set beyond the naming reference (Heroicons — see §42.10)
- Illustration or photography style
- A formal design system or component library implementation
- Dark mode for the product app (dark showcase tokens exist for the landing
  page only — a full app dark mode has not been designed)

The colour palette, typography system, logo, and landing page are implemented
(see §46.2 and §46.5). Those decisions are locked unless there is a concrete
product reason to revisit.

---

### 46.5 Landing Page — Implemented

The marketing landing page at `web/src/app/page.tsx` is implemented as a
single-file React component. This section documents its structure so it can
be maintained and extended without re-reading the source.

**Headline and positioning**

```
Badge:    "Announcement platform for partner networks"
H1:       "One message out."
Accent:   "Every response back."
Sub:      "Write once in plain language. ChannelOps formats it natively for
           each platform — Slack, Telegram, WhatsApp, and more — and brings
           every reply back to one place."
CTAs:     [Get started →]  [Try the demo]
```

**Navigation — MegaNav**

Full-width mega-nav with four dropdown panels. Click to open, Escape to close,
outside-click to close, scroll lock when open. Mobile collapses to a sheet.

| Menu | Columns |
|------|---------|
| Product | "What it does" (Send announcements, Partner conversations, Confirmations, API health checks) · "Stay in control" (Approvals, Send history) · Featured callout · Platform logos |
| Solutions | By role and industry |
| Pricing | Links to pricing section |
| Platforms | Grid of supported platforms |

**Page sections (in order)**

| Section | id | Description |
|---------|----|-------------|
| `HeroText` | — | Badge + headline + 2 CTAs |
| `DarkNetworkScene` | — | 6-step dark animated canvas: message composed → fans out to 5 platforms → 5 delivery dots → 3 replies in → confirmation ticks cascade. Auto-advances every 2.6 s. |
| `PlatformStrip` | — | Auto-scrolling ticker of platform logos (12 platforms, CSS animation) |
| `PublicDemo` | `#demo` | Live composer: user types any message → tabs show it reformatted as Slack mrkdwn, Telegram HTML, WhatsApp, Email. No account required. |
| `PartnerRepliesScene` | `#replies` | Animated 3-panel scene: reply inbox → thread detail → routing UI. Shows inbound messages centralised from multiple platforms. |
| `ConfirmationTrackingScene` | `#confirmations` | Animated 3-panel scene: partner list with ack status → reminder config → deadline progress bar. |
| `ApiHealthScene` | `#api-health` | 5-step animation: monitor config → HTTP check result → Slack alert routing. Fictional api.example.com demo. 2.2 s per step. |
| `PlatformEcosystem` | `#platforms` | Static grid of 12 supported platform cards with status badges. |
| `GettingStarted` | `#pricing` | 3-step onboarding: Connect channels → Write message → Review and send. |
| `FAQ` | — | 5-question accordion. |
| `CTAFooter` | — | "Ready to send your first announcement?" + footer nav. |

**Animated scene pattern**

All animated scenes (DarkNetworkScene, PartnerRepliesScene, ConfirmationTrackingScene,
ApiHealthScene) follow the same pattern:

```tsx
const [step, setStep] = useState(0);
const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

useEffect(() => {
  timer.current = setInterval(() => setStep(s => (s + 1) % (MAX + 1)), DURATION_MS);
  return () => clearInterval(timer.current);
}, []);
```

Step dots below each scene allow manual navigation. `prefers-reduced-motion`
disables all animations via CSS.

**Token constants**

All design tokens are declared as module-level `const` at the top of `page.tsx`
(e.g. `BG`, `ACCENT`, `INK`, `DK_BG`). Global CSS is injected as a template
string via `<style dangerouslySetInnerHTML={{ __html: GS }}/>`. No external
CSS files or Tailwind classes are used in the landing page — it is fully
self-contained with inline styles and the injected global sheet.
---

## 47. Implemented Features — Specification Reference

This section documents features that were implemented and are live in the codebase
but were not fully specified in earlier PRD sections. Each subsection provides the
authoritative spec for its feature. Where an earlier section mentioned the feature
in passing, the cross-reference is noted.

---

### 47.1 Emergency Stop

> Cross-reference: §7 mentions the Emergency Stop UI concept. This section is the
> API and behaviour specification.

Emergency Stop lets any org_owner or org_admin instantly halt all outgoing sends.
Scheduled announcements are held (not cancelled), active reminders are paused, and
ack follow-ups are suppressed. Already in-flight messages are not recalled.

**API**

```
GET  /api/emergency-stop
     → { active: boolean, activatedAt: string | null }

POST /api/emergency-stop/activate
     body: { reason?: string }
     → { ok: true, activatedAt: string }

POST /api/emergency-stop/deactivate
     → { ok: true }
```

**DB column:** `orgs.emergencyStopActive` (boolean), `orgs.emergencyStopAt` (timestamptz).

**Auth:** session required, any org member can read; activate/deactivate requires
org_owner or org_admin role.

**Worker behaviour:** the announcement dispatcher and reminder processor both check
`orgs.emergencyStopActive` before dispatching. If active, the job is re-queued with
a 60-second delay and continues to hold until deactivated.

---

### 47.2 Link Tracking — Redirect Handler

> Cross-reference: §8.8 describes the operator-facing UX. This section specifies the
> server-side redirect behaviour.

Short links are generated at announcement send time when link tracking is enabled.
Each URL in the announcement body is replaced with a short link of the form
`<APP_URL>/c/<code>`. `APP_URL` is the API's own public address, because the API serves the redirect. The worker reads
it too and falls back to `WEB_APP_URL` when it is not set. Confirmation links in email (`/ack/<token>`, `/ack/extend?token=`)
are built from the same address. The announcement page lists each link with its click count.

**Redirect route** (no auth — public):

```
GET /c/:shortCode
    → 302 redirect to the original URL
      (records click: timestamp, partner_id, announcement_id, platform, channel_id)
```

**Invalid / expired codes:** returns a styled 404 HTML page — never a JSON error,
because the recipient is a person in a browser.

**Click data shape (table: `linkClicks`):**

| Column           | Type        | Description                              |
| ---------------- | ----------- | ---------------------------------------- |
| shortCode        | text        | 8-char identifier                        |
| originalUrl      | text        | The destination URL                      |
| announcementId   | uuid        | FK → announcements                       |
| orgId            | uuid        | FK → orgs                                |
| partnerId        | uuid        | FK → partners (nullable if unknown)      |
| channelId        | uuid        | FK → channels                            |
| clickedAt        | timestamptz | NULL until first click                   |
| clickCount       | integer     | Incremented on each click (same code)    |

**Link tracking opt-in** is stored on `announcements.trackLinks` (boolean).

---

### 47.3 Announcement Language Variants

> New feature — not previously documented.

An announcement can have multiple language variants. Each variant stores an
alternative `source` (the markdown body) for a specific IETF language tag.
When a channel's preferred language is set, the dispatcher picks the matching
variant automatically; if none matches, the default announcement source is used.

**API** (all routes require session; announcement must belong to the caller's org):

```
GET  /api/announcements/:id/lang-variants
     → { variants: [{ id, language, source, createdAt }] }

POST /api/announcements/:id/lang-variants
     body: { language: string, source: string }
     → { variant: { id, language, source } }
     — 409 if the language already has a variant

POST /api/announcements/:id/lang-variants/translate
     body: { language: string }
     → { variant: { id, language, source } }
     — Calls Anthropic (claude-haiku-5-5) to translate the default source
       into the requested language. Requires BYOK Anthropic key or org AI quota.
     — 503 if no Anthropic key is configured.

DELETE /api/announcements/:id/lang-variants/:language
     → { ok: true }
```

**Partner preferred language:**

```
PUT /api/partners/:id/language
    body: { language: string }
    → { ok: true }
```

**DB table:** `announcementLangVariants` — columns: `id`, `announcementId`,
`orgId`, `language` (unique per announcement), `source`, `createdAt`.

---

### 47.4 Acknowledgment Escalation

> Cross-reference: §19 covers the ack UX. This section specifies the escalation
> configuration and progress API.

When ack tracking is active on an announcement, an optional escalation policy can
be attached. If the acknowledgment deadline passes with pending targets remaining,
the escalation fires: it can create a support ticket, notify designated contacts,
or both.

**API** (all routes require session):

```
GET  /api/announcements/:id/ack-escalation
     → { config: EscalationConfig | null, events: EscalationEvent[] }

PUT  /api/announcements/:id/ack-escalation
     body: {
       delayHours: number,       // fire this many hours after deadline
       createTicket: boolean,    // create a Linear/Jira ticket
       contacts: [{ name: string, email: string }]
     }
     → { config: { id, delayHours, createTicket, contacts: [...] } }

DELETE /api/announcements/:id/ack-escalation
     → { ok: true }

GET  /api/announcements/:id/ack-progress
     → {
         announcementId: string,
         deadline: string | null,
         total: number,
         acknowledged: number,
         extended: number,
         pending: number,
         acks: [{ partnerId, status, ackedAt, extendedAt }]
       }
```

**DB tables:** `ackEscalationConfigs`, `ackEscalationContacts`, `ackEscalationEvents`.

---

### 47.5 Browser Push Notifications

> New feature — not previously documented.

Operators can subscribe to Web Push notifications in their browser. When subscribed,
they receive push notifications for the same events configured in §9 Notification
Preferences (send failures, approval requests, deadline summaries, etc.).

**API** (all routes require session):

```
POST /api/push/subscribe
     body: {
       endpoint: string,          // browser push endpoint URL
       keys: { p256dh: string, auth: string }
     }
     → { ok: true }
     — Upserts the subscription for the current user+device.
       If the same endpoint already exists, it is updated in place.

POST /api/push/unsubscribe
     body: { endpoint: string }
     → { ok: true }

GET  /api/push/vapid-public-key
     → { publicKey: string }     // VAPID public key for client-side subscription
```

**Environment variables required:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
`VAPID_SUBJECT` (e.g. `mailto:support@channelops.io`).

**DB table:** `pushSubscriptions` — columns: `id`, `orgId`, `userId`, `endpoint`,
`p256dh`, `auth`, `userAgent`, `createdAt`, `updatedAt`.

**Browser support:** Chrome, Edge, Firefox (Safari requires `SAFARI_PUSH_ID`).

---

### 47.6 Operator Presence (Real-time SSE)

> New feature — not previously documented.

When multiple operators have the same announcement or conversation open, their
avatars are shown in real time ("3 people are viewing this"). This prevents
duplicate replies and coordinates concurrent approval actions.

**API** (all routes require session):

```
POST /api/presence/join
     body: { announcementId: string }
     → { ok: true }

POST /api/presence/leave
     body: { announcementId: string }
     → { ok: true }

POST /api/presence/heartbeat
     body: { announcementId: string }
     → { ok: true }

GET  /api/presence/:announcementId/stream
     → Server-Sent Events stream
       event data: JSON array of { userId, name, initials, color, lastSeen }
       Streams updates to all subscribers whenever the viewer list changes.
       Heartbeat timeout: 30 seconds (clients should POST /heartbeat every 15s).
```

**Implementation:** in-memory per process — presence is not persisted to DB and
resets on process restart. Scale-out requires a Redis pub/sub adapter.

**UI:** shown as a row of coloured initials avatars in the announcement detail
header and the approval panel.

---

### 47.7 Credits

> Replaces the earlier per-platform credit accounts and the email usage cap (see §14.1 and ADR 0020).

Email, SMS, WhatsApp, Line, Viber and AI sends are paid in credits. Each seat has a wallet per credit type (a monthly
allowance that expires, plus a top-up that never does), and the org has a reserve that admins buy into and move credits out
of. Every change is a row in the append-only `credit_ledger`. Slack, Teams, Telegram and Discord sends use no credits.

```
GET  /api/credits           → the signed-in person's wallets and, for owners and admins, the org reserve
GET  /api/sms/number        → the team's SMS number, rental prices and shared SMS credits
```

Staff set the credits one send costs (`credit_rates`, by type, country and category), the monthly allowance per seat, the
packs, and whether credits are enforced (`credits_enforced`), in the admin app (Credit settings). A send that cannot be paid
is refused with a plain message naming the missing credits; credits go back when the send fails before delivery.

**DB tables:** `credit_wallets`, `credit_ledger`, `credit_holds`, `credit_requests`, `credit_rates`, `credit_packs`,
`org_credit_overrides`. The old per-platform account, transaction and country-rate tables were dropped in migration 0092.

---

### 47.9 Approval Availability (Out-of-Office)

> Cross-reference: §3254 and §21 mention this setting. This section is the
> implementation spec.

Approvers can mark themselves as unavailable and designate a backup approver.
When an announcement enters the approval queue and the primary approver is OOO,
the system routes the approval request to the designated backup.

**API** (all routes require session):

```
GET  /api/approval-availability
     → {
         isUnavailable: boolean,
         unavailableUntil: string | null,       // ISO date
         backupUserId: string | null,
         backupUser: { id, name, email } | null
       }

PATCH /api/approval-availability
      body: {
        unavailableUntil: string | null,         // ISO date; null = clear OOO
        backupUserId: string | null              // must be a member of the same org
      }
      → { ok: true }

GET  /api/approval-availability/org-members
     → { members: [{ id, name, email }] }       // for the backup-user picker
```

**DB columns on `users`:** `approvalUnavailableUntil` (timestamptz),
`approvalBackupUserId` (uuid FK → users).

---

### 47.10 Email Bounce and Complaint Processing

> New feature — not previously documented.

ChannelOps listens for bounce and complaint events from the email provider and
automatically adds affected email addresses to the org's suppression list,
preventing future sends to those addresses. Each provider is an adapter behind
one `EmailProvider` interface (ADR 0036): it verifies the signature and turns the
provider's event into one of ours (`bounced` or `complained`).

**Inbound webhook:**

```
POST /webhooks/email/:provider      (POST /webhooks/resend is an alias for resend)
     Content-Type: application/json
     Signature checked by the provider's adapter. For Resend: Svix headers,
     RESEND_WEBHOOK_SECRET pasted as Resend shows it (whsec_...), and a
     message older than five minutes is refused. 401 for a wrong signature,
     503 while the secret is not set, 404 for an unknown provider.

     Handled events:
       bounced (hard)   → records the bounce and adds to blockList with reason 'bounce'
       bounced (soft)   → records the bounce only
       complained       → adds to blockList with reason 'complaint' (only when the
                          message had one recipient, since the event does not say who complained)
       (all other events)  → 200 OK, no action
```

An event counts only when exactly one organisation has an email channel for the
address. (With SES a complaint names the people who complained, so it is applied to each.)

**Registration:** configure this URL in the provider's dashboard under
"Webhooks". For Resend, set `RESEND_WEBHOOK_SECRET` to the signing secret Resend provides.

**Amazon SES (ADR 0039):** SES publishes bounces, complaints and received-mail notices to Amazon SNS topics that deliver to
`POST /webhooks/email/ses`. The adapter checks that Amazon SNS signed the message (the certificate must be at an Amazon SNS
address and not expired) and that the topic is in `SES_SNS_TOPIC_ARNS`; 401 for a bad signature, 503 while no topic is listed.
It confirms a subscription to one of those topics itself. A permanent bounce is hard, a transient or undetermined one is soft,
and a complaint names each person who complained. Each organisation has its own SES tenant and configuration set, so one
organisation's reputation or pause does not touch another's, and SES publishes the set's bounces and complaints to
`SES_EVENTS_TOPIC_ARN`. Received replies: SES stores each message in a private bucket (`SES_INBOUND_BUCKET`, objects expire
after two days) under `inbound/` and announces it; the adapter reads it from there (at most 30 MB), a virus or failed sender check
is rejected as spam, and a message that can never be read is recorded and answered 200. The AWS setup is in `deploy/ses/`.

**Choosing the provider:** staff choose the provider that new sending domains are
registered with, and that sends platform email in production, on the Email
providers page of the admin app (setting `active_email_provider`, audited, default
`resend`). A domain stays with the provider that holds it; a send from a verified
domain goes through that provider. A customer's own key (BYOK) is a credential for
the first provider and is used only there.

**DB table:** `blockList` — columns: `id`, `orgId`, `identifier` (email),
`platform` (`'email'`), `reason` (`'bounce'` | `'complaint'`), `createdAt`.
`org_email_domains` records `provider` and `provider_domain_id` for each domain.

---

### 47.11 Data Archive to External Storage

> New feature — not previously documented.

Every org can configure long-term archiving of announcement
and delivery data to their own S3-compatible bucket (Cloudflare R2, AWS S3,
MinIO, etc.). Archived data is formatted as newline-delimited JSON.

**API** (session required):

```
GET  /api/archive/settings
     → {
         enabled: boolean,
         retentionYears: number,          // 1–10, default 7
         s3Bucket: string | null,
         s3Prefix: string | null
       }

PATCH /api/archive/settings
      body: {
        enabled?: boolean,
        retentionYears?: number,          // 1–10
        s3Bucket?: string | null,
        s3Prefix?: string | null
      }
      → { ok: true }

GET  /api/archive
     query: ?limit=50&offset=0
     → { archive: [{ announcementId, archivedAt, s3Key, recordCount }], limit, offset }

GET  /api/archive/:announcementId
     → { entry: { announcementId, archivedAt, s3Key, recordCount } }
```

**DB columns on `orgs`:** `archiveEnabled`, `archiveRetentionYears`,
`archiveS3Bucket`, `archiveS3Prefix`.

**Environment variables required:** `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
`R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`.

---

### 47.12 Branded Reach Add-on API

> An email that uses a saved design (§8.12) shows the design's logo, top and bottom instead of the Branded Reach logo, header and footer text.

> Cross-reference: §5 at line 1363 describes the Branded Reach add-on commercially.
> This section is the management API.

Branded Reach is an optional add-on ($49/month) that enables dedicated platform
identities: a custom `@username` on Telegram, a dedicated WhatsApp number registered
under the org's own name, and a custom Line Official Account. It is available to every customer.

**API** (session required):

```
GET  /api/settings/branded-reach
     → {
         isActive: boolean,
         hasSubscription: boolean,
         platforms: [{ platform, status, identifier }],
         activatedAt: string | null
       }

POST /api/settings/branded-reach/activate
     body: { platforms: ['telegram' | 'whatsapp' | 'line'] }
     → { ok: true, subscription: { ... } }
     — 409 if already active

POST /api/settings/branded-reach/deactivate
     → { ok: true }
```

**DB table:** `brandedReachSubscriptions` — columns: `id`, `orgId`, `platforms`
(text[]), `activatedAt`, `deactivatedAt`, `status`.

---

### 47.13 Agent Trigger Public Webhook

> Cross-reference: §43 describes AI agent triggers. This section specifies the
> inbound webhook endpoint that external systems use to fire a trigger.

Agent trigger rules can be configured to fire when an external HTTP call arrives.
This lets any system (a CI pipeline, a cron job, a monitoring alert) initiate an
AI-drafted announcement or action without an operator being present.

**Public webhook endpoint** (no session auth — authenticated by trigger secret):

```
POST /api/agent-triggers/webhook/:triggerId
     Header: X-ChannelOps-Secret: <webhookSecret>
     body:   any JSON payload (passed to the AI as context)
     → { queued: true, jobId: string }
     — 404 if trigger not found
     — 401 if secret does not match (timing-safe comparison)
```

**Management API** (session required):

```
GET  /api/agent-triggers
     → { triggers: [{ id, name, spaceId, webhookUrl, webhookSecret, active }] }

POST /api/agent-triggers
     body: {
       name: string,
       spaceId: string,
       promptTemplate: string,          // AI prompt, may reference {{payload.*}}
       channelIds: string[],
       approvalRequired: boolean
     }
     → { trigger: { id, webhookUrl, webhookSecret } }

PATCH /api/agent-triggers/:id
      body: { name?, promptTemplate?, channelIds?, approvalRequired?, active? }
      → { trigger }

DELETE /api/agent-triggers/:id
       → { deleted: true }

POST /api/agent-triggers/:id/test
     → { queued: true, jobId: string }   // fires with empty payload
```

**Webhook secret:** auto-generated (UUID v4) at creation time. Rotate by calling
`PATCH` with `{ rotateSecret: true }`.

---

### 47.14 MCP Server

> Cross-reference: §43 mentions MCP server as a developer feature. This section
> is the endpoint and capability specification.

ChannelOps exposes a Model Context Protocol (MCP) server endpoint that lets AI
agents (Claude, GPT-4o, etc.) read and write ChannelOps data using standardised
JSON-RPC tool calls. The endpoint is authenticated by an API key with `mcp:*` scope.

**Endpoint:**

```
POST /mcp/v1
     Authorization: Bearer <api-key>
     Content-Type: application/json
     body: JSON-RPC 2.0 request

     → JSON-RPC 2.0 response
```

**Authentication:** Bearer token resolved against the `apiKeys` table.
Invalid or missing token → `{ error: { code: -32000, message: 'Unauthorized' } }`.

**Available tools (exposed via tools/list):**

| Tool name                   | Description                                      |
| --------------------------- | ------------------------------------------------ |
| `get_channels`              | List connected channels, optionally filtered by platform or space |
| `get_partners`              | List partners with connection status             |
| `list_announcements`        | Recent announcements with delivery summary       |
| `get_announcement`          | Full detail on one announcement including per-channel delivery |
| `create_announcement`       | Draft a new announcement (does not send)         |
| `get_conversations`         | Recent inbound partner messages                  |
| `get_spaces`                | List spaces the API key has access to            |
| `get_ack_progress`          | Acknowledgment progress for an announcement      |
| `get_delivery_log`          | Delivery log entries for an announcement         |

**Resources (exposed via resources/list):**

| Resource URI pattern        | Description                                      |
| --------------------------- | ------------------------------------------------ |
| `channelops://channels`     | Live channel roster                              |
| `channelops://partners`     | Partner list                                     |
| `channelops://spaces`       | Space list                                       |

**Hosting:** same origin as the API (`/mcp/v1`). No separate subdomain required
for initial deployment (see Open Question §22 Q18).

**API key scope:** keys must have the `mcp:read` scope to call read-only tools,
and `mcp:write` for create/update tools. Keys are created in Settings → Developer
API → API Keys.


### 47.15 Audiences

> Unit: DEV-114 (#411). Decision: ADR 0027.

An audience is a named label on channels (for example Validators, Exchanges). Every live channel
has at least one; a channel can have several. A test channel needs none (DEV-164, ADR 0032). Audiences belong to a Space: the name is unique within it, and a channel in several Spaces has an audience of each (DEV-129).

- **Adding a channel** (Slack, Telegram, Discord, WhatsApp, Teams, and the rest) asks "Live or Test?" first. Live asks for at
  least one audience; Test asks for none and hides the audience picker, the same on every platform.
- **Sending** an announcement asks "Send to": Everyone (all live channels in the Space), Audiences, or Specific channels.
  "One from each audience" picks one channel per audience, the server preferring a channel that covers several.
- **Specific channels works at any size.** It is one list: each channel once, with its platform and audiences beside it.
  A Space with 8 channels or fewer shows the plain list. A larger one adds a search (by channel name, workspace or
  platform, 250 ms after typing stops), an Audience and a Platform filter, and "Show more" (50 at a time, with "Showing 50
  of 1,240"). A picked row above the list shows every pick as a chip with a remove button, the count ("12 picked") and
  "Clear all", and keeps picks that a search no longer lists. "Recently used" offers the 8 channels this Space sent to in
  the last 30 days. There is no "select everything that matches". The reads are `GET /api/channels/pick`, `summary`,
  `recent` and `one-per-audience`, all answering "not found" for a Space the person cannot see (ADR 0028).
- **Fixed at approval.** The channels are decided when the announcement is approved and stored as its delivery rows.
  The worker sends to exactly those. A channel added to an audience later does not receive a scheduled send.
- **Preview** is built only for the platforms of the chosen channels. Nothing chosen: "Choose who this goes to."
- **A segment is not a send target.** Segments group partners (§29); a send targets channels. Sending to a segment is not built (backlog #545).
- **Reminders** take audiences or channels. A reminder tied to an announcement only reaches channels that
  received it ("That channel did not receive the first message." or, for an audience, "That audience did not receive the first message.").

Tables: `audiences`, `channel_audiences`, `announcement_audiences`, `announcement_channels`;
columns `announcements.audience_mode` (`all`, `audiences`, `channels`) and `reminder_configs.announcement_id`.
API: `GET /api/announcements/:id/recipients`; `PATCH /api/announcements/:id` takes `audienceMode`,
`audienceIds`, `channelIds`; `POST /api/reminders` takes `announcementId`, `channelIds`, `audienceIds`.

**Known gaps:** any org member can create a reminder in any Space (#432); add-channel routes need only org membership (#423); the recipients read performs a write (#430).

### 47.16 Lists are read one page at a time

Every list that can grow is read 50 rows at a time (ADR 0030). A list read takes `limit` (1 to 100, default 50) and an optional
`cursor`, and answers its usual key plus `nextCursor` (null on the last page) and, on the first page only, `total` for the current
search and filters. A read with no `limit` returns the first 50 rows, not every row: a customer calling the API with a key must follow
`nextCursor`. Search and filters run in the database; a cursor that cannot be read answers 400, and a Space the caller cannot see
answers "not found". The pages show "Showing 50 of 1,240" and "Show more".

Done so far: Announcements (`GET /api/announcements` with `q`, `status`, `spaceId`; newest first; migration 0106 adds the paging
indexes) and Channels (`GET /api/channels` with `spaceId`, `q`, `audienceId`, `platform`, `status`; name order; each row carries its
effectiveness `score`, so the page makes no request per channel; `GET /api/channels/health-summary` gives each platform's channel count
and how many are disconnected, for the Dashboard) and Partners (`GET /api/partners` with `spaceId`, `q` over name, contact name and
contact email, `engagement`; name order; channel counts for the page's partners only) and Segments (`GET /api/personalization/spaces/:spaceId/segments`
pages; `.../segments/:id/partners` returns one page of matching partner ids plus `count` on the first page, the rules being matched in the
database) and Reminders (`GET /api/reminders` with `spaceId`, `q` over title, `status`; newest first; the Space rule as for announcements) and the Suppression list (`GET /api/suppression` with `q` over the identifier, `reason`; newest first) and Conversations (`GET /api/conversations` with `status`, `type`, `held`, `spaceId`, `limit`, `cursor`; newest message first; rows past the first 100 are now reachable) and Activity (`GET /api/audit` gains `cursor` and `nextCursor`; `limit` and `offset` still work for older callers) and the Platforms page (`GET /api/connectors/slack/connections` and the Telegram one answer `channelCount` and the first five channels per connection; the Channels page (`GET /api/channels`) pages and searches the rest; Slack "Choose channels" reads one Slack page per request with Slack's own cursor and searches by name over up to five pages) and the settings lists (`GET /api/api-keys`, `/api/labels`, `/api/audiences`, `/api/announcement-templates` and `/api/campaigns` take `limit` and `cursor` and answer `nextCursor` and a first-page `total`; the API keys, Templates and Campaigns pages show "Show more", and the pickers that need every audience read all pages) and Spaces and Team (`GET /api/spaces`, `/api/spaces/directory`, `/api/spaces/:id/members`, `/api/spaces/:id/member-candidates`, `/api/team`, `/api/team/invites` and `/api/approval-availability/org-members` take `limit` and `cursor`; the Team page shows "Show more" for people and for invites; the Space switcher, the Spaces directory and the Space settings page read every page, 100 at a time, and say so if there are more than 50 pages; SCIM `GET /scim/v2/Users` reads by `startIndex` and `count` in the database, `count` at most 200) and the staff admin (`GET /admin/orgs` with `search` over name or slug, `GET /admin/orgs/:id/members` and `GET /admin/users` with `email` and `name` match part of the text; all take `limit` and `cursor`; `GET /admin/orgs/:id` answers `memberCount` and no longer lists the people; the admin pages show "Show more"). The guard is `api/src/__tests__/list-queries-are-bounded.test.ts`: a repository `list*` function with no limit must be named in
`list-queries.allowlist.ts` with a reason.

### 47.17 Each Space keeps its own replies, numbers, labels, templates and integrations

> Unit: DEV-129 (#445). Decision: ADR 0028.

One rule decides who may see a Space's rows: a member of the Space (any role), an Org Owner or an Org Admin. A request for a row of a Space the
person cannot see answers "not found".

- **Replies and analytics** follow the Space of their channel. Analytics takes `spaceId` or means "All my Spaces".
- **Audiences** belong to a Space (§47.15). **Announcement templates** belong to a Space or are shared with every Space; saving defaults to this Space,
  and an Org Owner or Org Admin can share with every Space.
- **Outbound webhooks** belong to a Space. An event reaches only the webhooks of its Space; `channel.disconnected` is sent once for each Space the channel is in.
  Managing needs Space Admin of that Space, an Org Owner or an Org Admin.
- **Endpoint monitors** and their rules belong to a Space. Partner mappings, rule destinations and alert channels may only name partners and channels of that Space.
  Listing and managing need Space Admin of that Space, an Org Owner or an Org Admin, because URLs and credentials can sit in a monitor.
- **Email sender.** Org Owners and Org Admins add, verify, change and remove email domains. A Space Admin sees domain names and status (never provider ids or DNS
  records) and chooses, for their own Space, a verified domain and a from name and address. The organisation's primary domain is the fallback.
- **Existing data** was placed by the migrations 0117 to 0120: audiences copied per Space of each channel; templates left shared; webhooks kept in every active Space
  (the original with its history in the oldest); monitors placed with their partner's Space, else the oldest, with anything pointing into another Space removed and noted.
- Platform connections, billing, credits, team, branding, SSO, API keys and security stay organisation-wide.
