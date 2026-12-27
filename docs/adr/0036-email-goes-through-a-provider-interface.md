# 0036. Email goes through a provider interface, and a domain records which provider holds it

- Status: Proposed
- Date: 2026-12-27
- Issue: #734

## Context
`CLAUDE.md` locks Resend as the email choice and the code names it: the domain routes call its API directly, the bounce webhook
checks its signature scheme, a customer's own key is a "resend" credential, and two columns hold its domain ids. Resend limits a
team to a fixed number of domains (1,000 on its Scale plan, then paid blocks), and a platform that sends for thousands of customer
domains will reach that. Amazon SES allows many more domains at a lower price but asks for more work from us. The owner wants to be
able to change email company without a rewrite and without customers noticing. ADR 0021 settled the same question for payments.

## Decision
- Everything that talks to an email company sits behind one `EmailProvider` interface with three parts: send a message, manage a
  sending domain (register, read, verify, remove), and check and parse a webhook into our own events. An adapter supports the parts
  its company offers.
- A provider is an adapter. Nothing outside the adapter folders imports a provider SDK, calls a provider address or names a provider;
  a test enforces it.
- A domain records the provider that holds it and that provider's id for it. A message from a verified domain uses that domain's
  provider; other mail uses the active provider.
- The active provider is an audited staff setting. It decides where new domains go and changes nothing that already exists. Several
  providers can be live at once.
- Resend is no longer the locked email choice. It is the first adapter. `CLAUDE.md` is updated in the same unit.
- Provider features with no equivalent in the interface (suppression lists, templates, link tracking, tenant isolation) stay inside an
  adapter or are not used.

## Consequences
- Adding a company is a new adapter and a setting, not a rewrite of sending, the domain screens or delivery tracking.
- Moving an existing domain between providers is possible but is not built here; the customer may have to change DNS records.
- A second provider means a second place to be set up, monitored and paid for.
- Complaints reported by a provider now block the address, as a hard bounce does.
- Every adapter must pass one contract test suite, and the api and worker copies are kept in step by shared test cases.

## Alternatives considered
- **Stay on Resend and buy more domain capacity:** least work today. Rejected: it keeps the lock-in and the cost grows with each
  block of domains.
- **Swap Resend for Amazon SES in one step:** solves the domain limit but keeps the lock-in, and changes sending, bounces and
  setup at once.
- **Wrap the providers only for sending:** the domain and bounce code would still name Resend, which is where most of the
  lock-in is.
