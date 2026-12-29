---
stage: spec
status: accepted
intent: ./intent.md
author: Obinna Johnson
created: 2026-12-27
---

# Spec: Email goes through a provider interface

Everything that talks to an email company (sending, a customer's domain, and bounce reports) moves behind one interface with an
adapter per company. Resend becomes the first adapter and behaves exactly as today. Each customer domain records which company holds
it, and staff choose which company new domains go to, so a second company (Amazon SES, built next) can be added without touching
the screens, the sending code or delivery tracking. This unit builds the interface, the Resend adapter, the other existing senders
as adapters, and a fake provider for tests. It does not build SES.

## Requirements
1. One `EmailProvider` interface has three parts, each implemented by an adapter: **send** (one message), **domains** (register,
   read, verify, remove a sending domain) and **events** (check a webhook and turn it into our own events). An adapter lists which
   parts it supports; calling an unsupported part gives a plain error, never a crash.
2. Adapters in this unit: `resend` (all three parts), `smtp` and `mailtrap` (send only; local and test use), and `fake` (all three,
   in memory, for tests). The `mailpit` option stays a way of choosing `smtp`.
3. No code outside the adapter folder names a provider: no `api.resend.com`, no `RESEND_*` variable, no `Resend` in an error or a
   screen text a customer sees. A test scans `api/src` and `worker/src` (excluding the adapter folder, tests and `.env.example`)
   and fails on a match.
4. Every call that registers, reads, verifies or removes a domain, in `routes/email-domains.ts` and `routes/branding.ts`, goes
   through the domains part. The two routes no longer contain a provider request helper.
5. The domain row stores the provider that holds it (`provider`) and that provider's id for it (`provider_domain_id`). Existing
   rows get `provider = 'resend'` and `provider_domain_id` copied from `resend_domain_id`. The old column stays for now.
6. DNS records are returned in one shape (`type`, `name`, `value`, `priority`, `status`, `purpose`), whatever the provider. The
   web pages show that shape and need no provider-specific code.
7. A send from a verified domain uses the provider that holds that domain. A send with no verified domain (the connection's own
   address, platform mail such as invites) uses the platform's active provider.
8. The platform's active provider is a staff setting, `active_email_provider`, changed in the admin app and audited, default
   `resend`. It decides where **new** domains are registered. Changing it moves nothing that already exists.
9. In production the setting chooses the sending provider for platform mail. `EMAIL_PROVIDER` still forces a provider and still
   overrides the setting; leaving it empty keeps today's behaviour (production uses the setting, development uses SMTP or
   Mailpit as now).
10. Webhooks arrive at `POST /webhooks/email/:provider`, which asks that provider's events part to verify the signature and
    parse the body. The existing `POST /webhooks/resend` keeps working and calls the same code. A signature that does not match
    is refused with 401; a provider that is not configured answers 503, as today.
11. A provider event becomes one of our events: `bounced` (with `hard` true or false and the bounce code) or `complained`. The
    block list and bounce record work from our event only. A complaint also blocks the address, as a hard bounce does today.
12. A customer's own key (`byok`) still works: it is a credential for the `resend` adapter and is used only by that adapter. A
    send with an own key goes through `resend` whatever the active provider is.
13. The worker and the api each hold their own copy of the send part and the provider registry (apps are self-contained). Shared
    cases in `tools/fixtures/email-provider-cases.json` (a message in, the request the adapter must make out) run in both apps'
    tests so the copies stay in step.
14. Every adapter passes one contract test suite against the interface: send returns a message id; register, read, verify and
    remove behave as the interface says; an event body parses to our events; a bad signature throws. The suite runs against
    `fake` and against `resend` with the network call replaced.
15. Behaviour that customers can see does not change: same emails (headers, attachments, unsubscribe link), same DNS records as
    Resend gives today, same domain status words, same errors in plain English.

## Design

### Data
Migration `0125_email_domain_provider.sql`:
- `org_email_domains.provider text NOT NULL DEFAULT 'resend'`
- `org_email_domains.provider_domain_id text`, backfilled from `resend_domain_id` in the same migration.
- DOWN drops the two new columns. `resend_domain_id` is not touched (removal is a later migration, once nothing reads it).
- `orgs.email_domain_resend_id` (the older one-domain path in `routes/branding.ts`) is read through the same interface: the
  route treats that domain as provider `resend`. No schema change for it.
- `system_settings` gets the key `active_email_provider` (no migration: the table holds free keys; default `resend` in code).

### Interfaces
```ts
type DnsRecord = { type: 'TXT' | 'CNAME' | 'MX'; name: string; value: string; priority?: number;
                   status: 'pending' | 'verified' | 'failed'; purpose?: string };
type ProviderDomain = { providerDomainId: string; status: 'pending' | 'verified' | 'failed'; records: DnsRecord[] };
type OutgoingEmail = { to: string; from: string; fromName?: string; subject: string; html?: string; text?: string;
                       headers?: Record<string,string>; attachments?: { filename: string; content: string; contentType?: string }[] };
type EmailEvent =
  | { type: 'bounced'; eventId: string; address: string; hard: boolean; code?: string }
  | { type: 'complained'; eventId: string; address: string };

interface EmailProvider {
  readonly name: string;
  send(message: OutgoingEmail, options?: { apiKey?: string }): Promise<{ messageId: string }>;
  readonly domains?: {
    register(name: string): Promise<ProviderDomain>;
    read(providerDomainId: string): Promise<ProviderDomain>;
    verify(providerDomainId: string): Promise<void>;
    remove(providerDomainId: string): Promise<void>;
  };
  readonly events?: { parse(input: { rawBody: string; headers: Record<string, string> }): EmailEvent[] }; // throws InvalidSignatureError
}
```
- Folders: `api/src/services/email-providers/{provider,registry,resend,smtp,mailtrap,fake}.ts` and
  `worker/src/services/email-providers/{provider,registry,resend,smtp,mailtrap,fake}.ts` (send part only in the worker). The registry
  returns the provider by name and the active one by setting. The existing `services/mailer.ts` keeps its public `sendEmail` and
  `emailConfigured` and calls the registry; its 29 importers do not change.
- Routes `email-domains.ts` and `branding.ts` call `registry.forDomain(row).domains`. Routes stay HTTP only; the domain logic
  moves into `services/email-domains.ts` (new), which uses repositories for the row.
- Webhook route: `routes/email-webhook.ts` (`/webhooks/email/:provider`); `routes/resend-webhook.ts` becomes a one-line alias.
- Admin app: a select for `active_email_provider` among the providers whose domains part exists, with the audit entry the other
  settings get. Wording: "Email provider for new domains". Choosing a provider that is not configured is refused with a plain message.
- Env: `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `EMAIL_PROVIDER` unchanged; documented in each app's `.env.example`.
- API contract: the domain routes return the same JSON as today; `records` gains `status` and `purpose` in a fixed shape. api and
  web are released together (web reads the new shape; the old shape keeps working for one release).

### Role and route matrix
No route changes who may do what. `GET /api/email-domains` and the domain routes keep today's roles (Space Admins read names and
status only; add, verify and remove need Org Owner or Org Admin). The new `/webhooks/email/:provider` is unauthenticated and
signature-checked like `/webhooks/resend`. Existing role-matrix tests keep passing, and one is added for the new webhook route
(refused with a bad signature, accepted with a good one).

## Policy check
+------------------------------------------+--------+------------------------------------------------------------------+
| Policy                                   | Result | Note                                                             |
+==========================================+========+==================================================================+
| Consistent with SAAS_PRD.md (or the      | pass   | PRD email-domain section updated in this unit                    |
| departure is stated)                     |        |                                                                  |
+------------------------------------------+--------+------------------------------------------------------------------+
| Locked stack and accepted ADRs not       | flag   | The locked stack names Resend for email. A new ADR makes it "one |
| contradicted, or a new ADR               |        | adapter", as ADR 0021 did for payments                           |
+------------------------------------------+--------+------------------------------------------------------------------+
| CLAUDE.md product rules hold (plain      | pass   | No new customer wording except the admin setting label           |
| language, env gate, UTC, one variant per |        |                                                                  |
| platform)                                |        |                                                                  |
+------------------------------------------+--------+------------------------------------------------------------------+
| Layering: routes HTTP only, services     | pass   | Provider calls leave the routes for services and adapters        |
| logic, repositories queries              |        |                                                                  |
+------------------------------------------+--------+------------------------------------------------------------------+
| Migrations have a working DOWN and       | pass   | 0125 additive; backfill is in the migration                      |
| replay on an empty database              |        |                                                                  |
+------------------------------------------+--------+------------------------------------------------------------------+
| Tenant isolation: no query can return    | pass   | Domain reads keep `orgId`. The webhook attributes a bounce only  |
| another org's rows                       |        | when exactly one org owns the address, as today                  |
+------------------------------------------+--------+------------------------------------------------------------------+
| Access: a role-by-route table names the  | pass   | Unchanged; new webhook route added to the matrix                 |
| role every changing route needs          |        |                                                                  |
+------------------------------------------+--------+------------------------------------------------------------------+
| Secrets stay out of code, logs, images,  | pass   | No new secret. Errors from a provider are logged without keys    |
| telemetry; new env vars in .env.example  |        |                                                                  |
+------------------------------------------+--------+------------------------------------------------------------------+
| API contract change: api and web         | pass   | Release rule stated                                              |
| released together                        |        |                                                                  |
+------------------------------------------+--------+------------------------------------------------------------------+
| CLAUDE.md, deploy docs and the PRD       | pass   | Stack row, env notes, PRD domain section                         |
| updated in this unit                     |        |                                                                  |
+------------------------------------------+--------+------------------------------------------------------------------+
| Decision made or changed (write the ADR  | yes    | ADR 0036 (Proposed), to be Accepted with the plan                |
| now)                                     |        |                                                                  |
+------------------------------------------+--------+------------------------------------------------------------------+

## Flagged concerns
- **The provider can differ per domain.** One organisation can have domains at two providers once SES exists. A message uses the
  provider of its sending domain, so a Retry still sends the same way. Nothing in this unit moves a domain between providers; that
  tool comes with SES.
- **Complaints block the address.** Resend sends complaint events today and we ignore them. Requirement 11 starts blocking on a
  complaint. This changes behaviour (fewer repeat sends to a person who marked mail as spam) and is the one deliberate departure
  from "nothing visible changes". Owner: confirm, or drop the complaint half and keep bounces only.
- **A provider outage.** There is no automatic fallback to a second provider in this unit. Switching is a setting, not a failover.

## Open questions resolved
- SES in this unit? -> No. The interface, Resend, the local senders and a fake provider are built now; SES is the next unit (owner).
- One provider for the platform, or per organisation? -> Platform-wide setting for new domains; a domain keeps its provider; an
  organisation's own key keeps using Resend (proposed; owner to confirm in acceptance).
- How do SES events arrive, and does SES tenant isolation belong in the interface? -> Left to the SES unit. The events part takes
  a raw body and headers, so an SNS message fits; tenant isolation stays inside an adapter (proposed).
- Keep a domain live on both providers while moving it? -> Left to the SES unit; the `provider` column makes it possible.
- SMTP and Mailtrap? -> Adapters with the send part only (proposed).
- Provider extras we do not use (suppression lists, templates, link tracking)? -> Not used; not in the interface (owner default).

## Out of scope
- The Amazon SES adapter and its infrastructure (the next unit).
- Moving an existing domain from one provider to another.
- Automatic failover between providers.
- Removing `resend_domain_id` and `orgs.email_domain_resend_id` (a later migration).
- Inbound email and reply handling.

## As built
- Requirements 1 to 15 are met across #735 (interface, adapters, migration 0125), #736 (domain routes and DNS guide), #737 (webhook route, complaints, own key) and this PR (worker send part, staff setting, docs).
- Departures from the text above, all recorded in the plan's Deviations log: provider status is the provider's own word; DNS records keep today's fields, so web needed no change; a complaint counts only when the message had one recipient; the `whsec_` secret is decoded and a five-minute window is enforced (the old route did neither); the staff setting is seeded by migration 0126.
- In production a send from a verified domain goes through the provider that holds the domain, then the staff setting. `EMAIL_PROVIDER` still forces a provider, and outside production the local sender is used as before, so development mail still goes to Mailpit.
- The worker holds a send-only copy of the adapters; the shared cases in `tools/fixtures/email-provider-cases.json` run in both apps.
- Follow-up: #738 (apply each webhook event once).
