# ChannelOps — Claude Context

The product is called **Sako** (getsako.app); ChannelOps is the internal name of the repo, packages, `CHANNELOPS_*` env
vars, images, database and cookies, and stays so (ADR 0046). Every customer-visible string says Sako.

ChannelOps is a multi-tenant B2B communication platform for teams managing large
networks of external stakeholders across messaging platforms — Slack, Teams, WhatsApp,
Telegram, Google Chat, Discord, Line, Viber, Mattermost, Email, SMS, and more.

**North star:** Write once. Deliver everywhere. Track every response.
**First value in under 3 minutes. Full power discovered over time.**

The full product spec lives in `SAAS_PRD.md` in this directory. Read it before making
any architectural or product decisions. The HTML version (`SAAS_PRD.html`) is generated
by `build_prd_html.py` — run `python3 build_prd_html.py` to regenerate after edits.

---

## What ChannelOps does

Two things:

**1. Announcements** — Operators write a message once. The platform formats it natively
for every connected channel (Slack mrkdwn, Telegram HTML, WhatsApp template, etc.) and
delivers it to every partner simultaneously. Operators see per-channel delivery status
and confirmation tracking in real time.

**2. Reminders** — Recurring check-ins that ask recipients to confirm they have completed
an action. Reminders re-send on a schedule until the deadline or until all targets
acknowledge. Progress is tracked per-target.

---

## Tech Stack — locked decisions

Do not revisit these without a concrete reason. Switching mid-build is weeks of rework.

### Repo structure — four self-contained apps

```
channelops/
├── web/          # Next.js 15 (App Router) — customer UI
├── admin/        # Next.js 15 — internal admin panel (port 3002)
├── api/          # Hono + Zod — REST API + webhook ingestion
└── worker/       # Node.js + BullMQ — scheduler, reminders, ack polling
```

Each app is fully self-contained with its own `package.json`, `tsconfig.json`, `node_modules`, and (for api) `migrations/`.
The db schema, types, and utilities are inlined into `src/db/` and `src/types/` within each app that needs them.

Start them in separate terminals:
- `cd web && npm run dev`
- `cd api && npm run dev`
- `cd worker && npm run dev`
- `cd admin && npm run dev`

### Framework choices

+----------------+-------------------+---------------------------------------------------------------------------------+
| Layer          | Choice            | Reason                                                                          |
+================+===================+=================================================================================+
| Frontend       | Next.js 15 (App   | RSC, file-based routing, strong AI codegen support                              |
|                | Router)           |                                                                                 |
+----------------+-------------------+---------------------------------------------------------------------------------+
| API backend    | Hono + Zod        | Lightweight, TypeScript-first, ultrafast. Routes are plain functions.           |
+----------------+-------------------+---------------------------------------------------------------------------------+
| Background     | Node.js + BullMQ  | Scheduled sends, retries, ack polling. Long-running, not HTTP.                  |
| jobs           |                   |                                                                                 |
+----------------+-------------------+---------------------------------------------------------------------------------+
| Database       | PostgreSQL +      | TypeScript-first ORM, SQL-close, no magic                                       |
|                | Drizzle ORM       |                                                                                 |
+----------------+-------------------+---------------------------------------------------------------------------------+
| Auth           | Better Auth       | Self-hosted OSS. Sessions, MFA, SSO, org membership. We own the data.           |
+----------------+-------------------+---------------------------------------------------------------------------------+
| Job queue      | BullMQ + Redis    | Dead-letter queues, per-platform rate limiting, retry logic built in            |
+----------------+-------------------+---------------------------------------------------------------------------------+
| Payments       | `PaymentProvider` | ChannelOps owns seats, renewals and credits; a provider only takes payments     |
|                | interface         | (ADR 0021)                                                                      |
|                | (Flutterwave      |                                                                                 |
|                | first; Stripe or  |                                                                                 |
|                | others as         |                                                                                 |
|                | adapters)         |                                                                                 |
+----------------+-------------------+---------------------------------------------------------------------------------+
| Email          | `EmailProvider`   | Invites, approval notifications, scheduled reports; a provider only sends,      |
|                | interface (Resend | holds domains, reports bounces and receives replies (ADR 0036, 0039)            |
|                | and Amazon SES;   |                                                                                 |
|                | others as         |                                                                                 |
|                | adapters)         |                                                                                 |
+----------------+-------------------+---------------------------------------------------------------------------------+
| Object storage | Cloudflare R2     | Attachments, exported reports. No egress fees.                                  |
+----------------+-------------------+---------------------------------------------------------------------------------+
| Structure      | Self-contained    | Each app has its own package.json, node_modules, and tsconfig                   |
|                | apps              |                                                                                 |
+----------------+-------------------+---------------------------------------------------------------------------------+
| Deployment     | Docker on one AWS | web, api, worker and admin as separate containers from GHCR images; Terraform   |
|                | server            | makes the server, Ansible sets it up, nginx serves HTTPS (`deploy/README.md`,   |
|                |                   | ADR 0001)                                                                       |
+----------------+-------------------+---------------------------------------------------------------------------------+
| AI             | @anthropic-ai/sdk | Formatting, classification, Auto-pilot (haiku for classification, sonnet for    |
|                |                   | composition)                                                                    |
+----------------+-------------------+---------------------------------------------------------------------------------+

### Why Hono over NestJS

Hono routes are plain functions. The AI generates them correctly and they are
readable at a glance. NestJS enforced structure (modules, DI, decorators) pays
off at 5+ engineers writing independently — not before. When the team grows to
that size, evaluate migration. Until then, enforce structure through conventions:

```
apps/api/src/
├── routes/           # Hono route + Zod schema + OpenAPI spec
├── services/         # Business logic — no HTTP concepts
├── repositories/     # Drizzle queries — no business logic
└── middleware/       # Auth, rate limiting, logging
```

Routes handle HTTP only. Services hold all logic. Repositories hold all queries.
This is non-negotiable from commit one. The repository conventions (required `orgId` on every tenant query, staff
queries in `repositories/admin/`) are in `docs/adr/0017-repositories-own-queries-and-tenant-scope.md`. A route that
imports `drizzle-orm` or the `db` folder fails lint (`api/eslint.config.mjs`).

### Why Better Auth over Clerk/Auth0

Better Auth is open-source MIT, runs on our Postgres DB, no third party holds
user credentials. Covers: sessions, MFA (TOTP + backup codes), SSO (SAML/OIDC)
for every customer, org membership, invite flows, API key issuance. Do not switch
to a managed provider unless Better Auth has a critical unpatched CVE.

---

## Database migrations — rules

Every schema change is a versioned migration file with both UP and DOWN.
No exceptions. No migration ships without a working DOWN.

```
packages/db/migrations/
  0001_initial_schema.sql
  0002_add_spaces.sql
  0003_add_channels.sql
  ...
  NNNN_<description>.sql    # always 4-digit zero-padded
```

Each file structure:
```sql
-- UP
ALTER TABLE ...;

-- DOWN
ALTER TABLE ...;  -- must fully reverse the UP
```

Migration rules:
- Never edit a migration after it has been applied
- Every migration has a working DOWN
- Never drop a column in the same migration that removes the code using it
- Additive changes first, removals in a later migration
- NOT NULL columns always have a DEFAULT or a backfill in the same migration
- UNIQUE and index additions on a table that grows use CONCURRENTLY in production: make `-- NO TRANSACTION` the first
  line of the file (ADR 0035). The runner then runs each statement of UP and DOWN on its own, outside a transaction
  (every statement ends with `;` at the end of a line, no `$$` bodies). Such a file is not atomic, so keep it to index
  work and make every statement safe to run again (`IF NOT EXISTS`, `IF EXISTS`); after a failure drop the invalid index
  and run again.

Tracking table (created in 0001):
```sql
CREATE TABLE schema_migrations (
  version     TEXT PRIMARY KEY,   -- '0003_add_channels'
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  applied_by  TEXT NOT NULL       -- service name or 'manual'
);
```

Runner: auto-runs on startup before first request. Wraps each migration in a
transaction — partial applies are impossible, except in a `-- NO TRANSACTION` file. Manual rollback: `node migrate down`
applies the DOWN of the most recent migration. `--steps N` rolls back N.

---

## Environment variables & ports — naming rules

- **Ports:** web 3000 · api 3001 · admin 3002. Never reuse a port across apps.
- `NEXT_PUBLIC_*` is for **browser** code only. Next.js bakes it into the bundle at
  **build time**, so it is public and cannot change at runtime. Never put a secret in one.
- **Server-side** calls from web/admin to the API use a runtime variable:
  `INTERNAL_API_URL` (web) and `API_URL` (admin). Inside Docker these are `http://api:3001`.
- `APP_URL` = the **API's own** public URL (OAuth redirects, webhooks). The **web app's**
  URL is `WEB_APP_URL` (api and worker both read it).
- `ADMIN_JWT_SECRET` must be identical in `api` and `admin`.
- URLs people open in a browser (dashboard links in emails, invite/portal links, post-OAuth redirects,
  CORS / trusted origins) come from `webAppUrl()` (`api/src/lib/web-url.ts`, `WEB_APP_URL`), never directly
  from `APP_URL`. The API's own URL is `apiPublicUrl()` / `APP_URL`.
- Cloud deploys run migrations as a separate step (`RUN_MIGRATIONS_ON_START=false`, `npm run migrate:prod`) and
  gate on `GET /health/ready`. Migrations must replay on an empty database; never rely on hand-made columns.
- Document every new variable in that app's `.env.example`. The `env-example` CI job (`tools/ci/check-env-example.py`) fails when
  non-test code reads a variable the app's example file does not list (a commented `# NAME=` line counts).

---

## Core data model (quick reference)

```
orgs                  — one billing account, one subscription
users                 — org members; org_role = org_owner | org_admin | NULL
spaces                — isolated operational contexts within an org
space_members         — user ↔ space with a role (space_admin|operator|drafter|viewer)
platform_connections  — one row per connected workspace/account per platform; one per Telegram bot or Slack app (ADR 0033)
channel_connections, connection_brandings, connection_audiences — which bots/apps reach a channel, their look (Space → bot/app → org; an own app or bot has no org fallback, ADR 0034), audience limits
channels              — one row per connected channel/group (linked to platform_connection)
audiences, channel_audiences — named labels on channels, one set per Space (at least one per live channel; a test channel needs none, ADR 0032)
announcement_templates, outbound_webhooks, endpoint_monitors — each has a Space (a template may be shared with every Space, space_id null); webhooks and monitors are managed by Space Admins of that Space
partners              — external stakeholder entities (company or individual)
announcements         — one row per announcement (source markdown, status, send_at; `attachment_urls` and `attachments`, the name, type, size and kind of each file)
announcement_audiences, announcement_channels — who an announcement goes to (fixed at approval, ADR 0027)
space_join_requests   — a person asking to join a by-invitation Space (pending|approved|declined|withdrawn)
variants              — one row per platform per announcement (rendered payload)
delivery_log          — one row per channel per announcement (status, sent_at, error)
email_threads, inbound_emails, inbound_email_attachments — email replies: a thread owns the `r+<token>@<reply domain>` address (ADR 0037), a row per received message, a row per attachment
email_daily_sends, email_deliverability_alerts — emails sent per organisation, domain and UTC day (the daily limit), and open or resolved bounce/complaint alerts; `orgs.email_paused_at` pauses an organisation's email, `channels.consent_confirmed_by/_at` record the consent tick (ADR 0041)
email_designs — saved email designs, one Space each, stored as validated data and rendered by the api (ADR 0038); `announcements.email_design` keeps the announcement's own copy plus the sender's sign-off, `email_design_id` the saved design it came from
email_images, email_signatures — a Space's uploaded design pictures (one row per upload, newest first), and a person's saved sign-off (one per user and org)
reminder_configs      — recurring check-in configs (interval, deadline, status); announcement_id ties one to an announcement
target_acknowledgments — per-target ack tracking for reminders
announcement_confirmations — one row per person who pressed a Discord Confirm button (ack, Discord user id and name, time)
whatsapp_linked_sessions, whatsapp_linked_keys, whatsapp_linked_targets, whatsapp_linked_risk_acceptances — the unofficial linked-phone WhatsApp method (ADR 0043): an encrypted session and its keys for each linked number (held by the `whatsapp-linked` process, off unless `WHATSAPP_LINKED_ENABLED`), the groups and channels it may post in, and who accepted the risk notice. Files and link cards go out from the same number (ADR 0044): a file is uploaded once per number and kind of target and cached in Redis for a day
`delivery_log` also holds `delivered_at` and `read_at` (set from Meta's status webhook) and the status `waiting` (official WhatsApp: the notice template went out, the full text follows when the partner replies, ADR 0045)
```

Full schema with all columns, indexes, and FK constraints: see SAAS_PRD.md §10.2.

---

## Key product rules (do not violate)

- **Plain language everywhere.** No jargon in the UI. "Variant" → "Preview". "Ack" → "Confirmation". "Space" is a Space everywhere (the switcher is always visible); its one-line meaning is "A Space keeps one team's channels, messages and members apart from another's." "Monitoring" → "See partner replies". If a word needs defining, change the word.
- **One variant per platform, not per channel.** Render once, fan out to all channels on that platform. Never render separately per channel — wastes tokens, risks inconsistency.
- **Test sends are always immediate.** `env=test` channels receive instantly, every time. No scheduling option for test.
- **`env` is the safety gate.** Test and production targets never cross. Enforced in dispatcher before every send.
- **`send_at` stored in UTC always.** UI converts local time to UTC before sending to API.
- **Cancellation only applies to `approved` (scheduled) announcements.** Drafts are deleted, not cancelled.
- **Migrations: never edit an applied migration.** Always add a new one.
- **Secrets never hardcoded.** All tokens and credentials come from environment variables.
- **A Space's rows stay in the Space (ADR 0028).** A route that takes the id of something a Space owns (an announcement,
  a partner, a reminder, a webhook and so on) loads it through the Space-aware helper (`announcementFor`,
  `getVisiblePartner`, `canSeeSpace`), never through an org-only read such as `getAnnouncement(db, id, orgId)`. A row in
  a Space the caller cannot see answers 404, the same as an unknown id, never 403 or a 200 with empty data. A new such
  route is added to the role matrix (`role-route-matrix*.test.ts`) and, for announcements, to the list in
  `announcement-routes-unseen-space.test.ts`, which fails when the assembled app has a route under
  `/api/announcements/:id` that the list lacks. Only announcements have that completeness check so far.

---

## Roles (flat, 6 total)

```
Org Owner      — full access, billing, can delete org
Org Admin      — full access except billing deletion
Space Admin    — full access within their Space(s)
Space Operator — send, schedule, test, retry within their Space(s)
Space Drafter  — create and edit drafts only (cannot send)
Space Viewer   — read-only within their Space(s)
```

Full RBAC matrix: SAAS_PRD.md §16.

---

## Pricing (summary)

One seat-based plan (ADR 0020). Every customer has every feature and pays for seats (people with a login, not deactivated).
The only limits are seats and credits: no cap on channels, Spaces or team members. Credits (email, SMS, WhatsApp, Line,
Viber, AI) are held in a wallet for each seat. No feature is held back by plan: SSO, SCIM and a custom domain are open to
every customer, and a new gate or plan needs a new ADR (0029). An org's plan is `trial` or `seat`.

The price per seat, annual discount, grace days, allowances, credits per send and packs are set by `super_admin` staff in the
admin app (audited), never in code. Payments go through the `PaymentProvider` interface (ADR 0021).

Full pricing: SAAS_PRD.md §14.1.

---

## Landing page — implemented

The landing page is live at `web/src/app/page.tsx`, built from small components in
`web/src/components/landing/` and `landing.css` (no Tailwind, no client JavaScript). Full spec: SAAS_PRD.md §46.5.

**Headline:** "One message out. / Every response back."
**Badge:** "Partner communication platform"

**Colour palette (locked, ADR 0046):**
- Background (Paper): `#F7F6F3`
- Ink: `#141A33` (text, default button, sidebar)
- Signal coral: `#FF5A3C` (status markers, focus ring, the one call to action, with ink text on it)
- Coral deep: `#C42E14` (links and small text; never white text on plain Signal)
- Dark bands: `#141A33` (the hero strip and the closing band)

**Typography:** Inter (UI) + Sora Bold (headings and the wordmark). No synthetic italics.

**Sections in order (DEV-195):** MegaNav → Hero (headline, one Signal call to action, an editor that types a message and the globe with the twelve platform marks orbiting it) →
HowItWorks → ProductView (static list with the five status markers) → Platforms (names only) → PricingPointer (no prices) →
Faq → ClosingBand → footer. One motion only: the hero demo loop (a message types itself in an editor, is sent, and lights up each orbiting platform mark), written in CSS and switched off under `prefers-reduced-motion`. No timers,
no demo scenes. `landing-page.test.tsx` holds the order.

---

## What to build first (Phase 1 scope)

See SAAS_PRD.md §17 for the full build roadmap. Phase 1 covers:
1. App scaffold (three self-contained apps: web, api, worker)
2. Database migrations runner + `0001_initial_schema.sql`
3. Better Auth setup (sessions, org membership, invite flow)
4. Core announcement flow (draft → format → test → send)
5. Slack + Telegram + Discord connectors
6. Basic delivery tracking
7. Landing page

Everything in Phase 1 is single-Space, single-org. Multi-tenancy layering comes
in Phase 2.

---

## Language and style

- TypeScript throughout — no JavaScript files in any app
- No `any` types — use `unknown` and narrow
- Zod for all external input validation (API boundaries, env vars, webhook payloads)
- Claude model names and `max_tokens` are never written at a call site: use `aiModel(tier)` and `aiMaxTokens(tier)` from
  `src/lib/ai-models.ts` (api and worker each have one). Override with `AI_MODEL_<TIER>` / `AI_MAX_TOKENS_<TIER>`; lint rejects a `claude-` literal elsewhere
- Drizzle for all DB queries — no raw SQL except in migrations
- A list that can grow is read one page at a time (`limit`, `cursor`, `nextCursor` from `src/lib/paging.ts`, ADR 0030); a repository `list*` function with no limit fails `list-queries-are-bounded.test.ts` unless it is allowlisted with a reason
- All dates stored and compared in UTC
- Error messages are plain English — no stack traces, no HTTP codes in customer-facing surfaces
- Each app runs independently: `npm run dev` from its own directory

### Design principles and how they are enforced

The principles and which ones are strict or goals are in `docs/adr/0016-enforce-design-principles-in-ci.md`. In short:
no import cycles, no `any`, no imports across app folders and no route that imports the database fail CI (`npm run lint`
in each app). Nesting deeper than 4 and more than 5 parameters are errors (use an options object). File size (500 lines),
function length (80 lines in api and worker, 200 in web and admin; tests excluded), function complexity and cognitive
complexity (15, `eslint-plugin-sonarjs`) are warnings held at a ceiling: each app's lint script runs
`eslint . --max-warnings N`. **Never raise N to make a build pass.** A change that removes warnings lowers N in the same
pull request. The one exception is switching on a new rule: the pull request that switches it on sets N to the measured count (recorded
in the unit's baseline), also when several rules land together, and nothing raises it afterwards. The measured counts are in
`docs/work/DEV-074-enforce-design-principles/notes/baseline.md` and `docs/work/DEV-081-function-length-limits/notes/baseline.md`.
Copied code is held by `npm run duplicates` (jscpd, installed from `tools/jscpd/package-lock.json`; the threshold is in each
app's `.jscpd.json`): a change that raises the share of duplicated lines fails CI, and one that removes copies lowers the
threshold in the same pull request. It runs per app, so code copied between apps is not counted.

## Code comments

Comments go stale, and a stale comment misleads the next reader (human or agent) into reasoning from something false.

- **Default to no comment.** Write one only when the code cannot explain itself: a non-obvious invariant, an ordering
  constraint, an external quirk (a vendor API, the database pooler, a platform limit), or why something sits where it does.
  Prefer a clearer name or a smaller function.
- Never restate an identifier or the control flow. Never narrate what a change did or why it was made: that belongs in the
  commit and the PR. No issue, PR or incident numbers in comments. Citing the ADR that imposes a constraint is fine.
- What stays: license headers if any, tool directives (`// @ts-expect-error` with its reason, `eslint-disable` with its
  reason), and the doc comment on an exported API where the project already uses them.
- A comment that contradicts the code is a bug. Confirm against the code, then fix or delete it in the same change.

---

## SDLC — Definition of Done

Every feature, connector, or PRD item is **not done** until all of the following pass.
Do not commit, do not report completion, do not move on until every box is checked.

### 1. Read the PRD first, and have an issue
Every change links a backlog issue, or states why none is needed. Create it first if it is missing (`CONTRIBUTING.md` step 1).
The `process` workflow fails a PR whose body has no `Refs #N` / `Closes #N` (or `No issue: <reason>`), and the commit hook
(`.claude/hooks/guard-git.sh`) blocks a commit without `(#N)`. Work below the unit threshold follows the PR-only checklist
in the `ai-sdlc` skill.

Decisions are recorded in `docs/adr/` (one immutable file each, see its README). A change that makes a new architectural
decision, or changes one an accepted ADR or the locked stack above already makes, needs a new ADR in the same PR. Do not
edit an accepted ADR; supersede it. `REVIEW.md` is the standard `/code-review` applies.

Work that spans more than one PR, or makes a decision, follows the `ai-sdlc` skill (`.claude/skills/ai-sdlc/SKILL.md`):
intent, spec, plan and review in `docs/work/DEV-NNN-<slug>/`, accepted by the owner at each gate. A change that fits
one PR stays PR-only. Start a unit with the skill, not by writing code.

Before writing any code for a feature, read the relevant PRD section (`SAAS_PRD.md`).
If the spec is ambiguous, use the most conservative interpretation and note it in the commit message.

### 2. Implementation
- Code written in the correct layer: routes handle HTTP only, services hold logic, repositories hold queries
- No hardcoded secrets — all tokens and credentials from environment variables
- Zod validation on every external input (API routes, webhook payloads, env vars)
- No `any` types

### 3. Tests — mandatory, written in the same task as the implementation
Every new service, connector, or sender gets a test file. No exceptions.

+--------------------------------------------+--------------------------------------------------+
| What changed                               | Test file required                               |
+============================================+==================================================+
| `api/src/routes/connectors/<platform>.ts`  | `api/src/__tests__/<platform>-connector.test.ts` |
+--------------------------------------------+--------------------------------------------------+
| `api/src/services/<platform>-connector.ts` | same file as above                               |
+--------------------------------------------+--------------------------------------------------+
| `worker/src/senders/<platform>.ts`         | `worker/src/__tests__/<platform>-sender.test.ts` |
+--------------------------------------------+--------------------------------------------------+
| New API route (non-connector)              | `api/src/__tests__/<feature>.test.ts`            |
+--------------------------------------------+--------------------------------------------------+
| Webhook inbound handler                    | tested inside the connector test file            |
+--------------------------------------------+--------------------------------------------------+

Minimum coverage per test file:
- Happy path: connection succeeds, message sends
- Error path: upstream API fails, missing credentials
- Edge cases specific to the platform (e.g. rate limits, 24-hour window, signature verification)
- For inbound webhooks: valid payload accepted, invalid signature rejected

Use `vi.stubGlobal('fetch', mockFetch)` to mock external HTTP. Never hit live APIs in tests.
Use `vi.mock('../db/index.js', ...)` for DB. Use `vi.stubEnv` for env vars.

### 4. Typecheck
All three apps must pass before commit:
```
cd api    && npm run typecheck
cd web    && npm run typecheck
cd worker && npm run typecheck
```
Zero errors. Do not suppress errors with `as any` or `@ts-ignore`. Also run `npm run lint` and `npm run format:check` in each app you changed (`npm run format` fixes formatting);
both must exit 0, and lint must not raise its `--max-warnings` ceiling.
Before a push, the secret scan must pass: `gitleaks detect --config .gitleaks.toml --log-opts=origin/main..HEAD`. The git guard hook
(`.claude/hooks/guard-git.sh`) runs it on every `git push` and blocks on a finding; CI runs the same scan. The scan cannot tell a fake value
from a real one, and it can read a URL as a key: add the exact text of a fake fixture to `.gitleaks.toml`.

### 5. Tests pass
```
cd api    && npm test
cd worker && npm test
```
All tests green. If a pre-existing test breaks, fix it — do not skip or comment it out.

**Never run `api` tests against a production database.** Integration tests sign up and delete real users and orgs in
whatever `DATABASE_URL` points to. The hosted Supabase database is the project's shared **test** database: run the api
tests against it with `ALLOW_REMOTE_TEST_DB=1`. Never run `migrate.ts down` against it (the migration round trip runs in
CI, or in a throwaway local Postgres from the root `docker-compose.yml`). The test setup refuses any `DATABASE_URL` that
is not localhost, a loopback address or a container service name, unless `ALLOW_REMOTE_TEST_DB=1` is set on purpose.

### 6. UI changes (web only)
If any page or component changed:
- Start `cd web && npm run dev`
- Open the page in the browser and verify the golden path works
- Check for visual regressions on adjacent pages
- The app screens (`web/src/app/(app)`) are light-only, with no dark theme, so check light mode (the landing page's dark scenes and the shadcn `dark:` classes in `components/ui` are not part of this rule), and use the CSS variables from `globals.css` (no hardcoded `rgba`, no undefined variables, no dark-theme Tailwind colours such as `text-slate-300` on a light page). Check dark mode again only once a dark theme exists

### 7. Commit
Commit message format:
```
<type>: <short summary>

- Bullet list of what changed
- Include test file names

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
```
Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`

The subject ends with the issue number, like `fix: thing (#184)`. On a `fix/` branch that changes source, commit the
failing test first and on its own; a later commit holds the fix. A commit that holds both fails the `process` check.

Commit on a feature branch, never on `main`. Branch names: `feat/`, `fix/`, `docs/`, `chore/`, `refactor/`, `test/`.

Before creating a branch: `git checkout main && git pull`. **Always branch from the latest `main`.** One purpose per
branch, and do not branch off another unmerged branch unless the change truly depends on it.

### 8. Push the branch and open a pull request
`git push -u origin <branch>`, then open a PR into `main` using the template. **Never push to `main` directly:**
images are published only for a `v*` tag (ADR 0026). Run `/code-review` on the PR, handle the findings, wait for the
checks, then merge it with `gh pr merge --merge --delete-branch` once every check is green and the review is recorded
(ADR 0023; a pull request that asks the owner something, or needs an owner step first, waits for the owner). Never use
`--admin`, tag a release or deploy without the owner's approval. The full workflow, including releases, is in `CONTRIBUTING.md`.
