# Architecture Decision Records

An ADR records one significant decision: the problem that forced it, the decision, and what it makes easier
or harder. Code shows what the system does; the ADR shows why that path was chosen, so it can be revisited
with the original reasons in hand.

## Conventions

- **One decision per file.** Filename `NNNN-short-kebab-title.md`, numbers zero-padded and never reused,
  even if an ADR is rejected or superseded.
- **When one is needed:** a change makes a new architectural decision, or changes one an accepted ADR (or the
  locked stack in `CLAUDE.md`) already makes. It is about decisions, not files. A bug fix or a feature built
  inside an existing decision needs no ADR.
- **Immutable once Accepted.** Do not rewrite the decision. To change course, write a new ADR and set the old
  one's status to `Superseded by NNNN`. The `Status:` line and a `Later changes` section may be updated; the
  rest may not.
- **Status** is one of: `Proposed`, `Accepted`, `Rejected`, `Deprecated`, `Superseded by NNNN`.
- **Proposed to Accepted:** the PR that carries the change is the proposal. The ADR is `Proposed` while that
  PR is open and flips to `Accepted` in the commit that merges it. The owner decides.
- **Add the ADR to the index below in the same PR.** Link the issue it comes from.

## Template

```markdown
# NNNN. Title

- Status: Proposed | Accepted | Rejected | Deprecated | Superseded by NNNN
- Date: YYYY-MM-DD
- Issue: #NN

## Context
The problem and the constraints that matter.

## Decision
The decision, stated plainly.

## Consequences
What becomes easier or harder, including new obligations and risks.

## Alternatives considered
The options that were weighed, and why they were not chosen.
```

## Index

ADRs 0001 to 0013 were carried over on 2026-11-29 from `deploy/DECISIONS.md` (Decision, Why and Trade-off
became Decision, Context and Consequences). Their content is unchanged, so they have no Alternatives section
where the original did not name one.

- [0001. Host on AWS, not Oracle Always Free](0001-host-on-aws-not-oracle-always-free.md): Accepted
- [0002. Region: Mumbai (`ap-south-1`)](0002-region-mumbai-ap-south-1.md): Accepted
- [0003. Terraform, Ansible and Compose each do one job](0003-terraform-ansible-and-compose-each-do-one-job.md): Accepted
- [0004. Terraform state in S3 with locking](0004-terraform-state-in-s3-with-locking.md): Accepted
- [0005. Supabase for the database, Redis as a container](0005-supabase-for-the-database-redis-as-a-container.md): Accepted
- [0006. No reserved IP, and DNS done by hand](0006-no-reserved-ip-and-dns-done-by-hand.md): Accepted
- [0007. Multi-architecture images, pinned by digest](0007-multi-architecture-images-pinned-by-digest.md): Accepted
- [0008. Turn off prepared statements for the database pooler](0008-turn-off-prepared-statements-for-the-database-pooler.md): Accepted
- [0009. Self-host the fonts](0009-self-host-the-fonts.md): Accepted
- [0010. Publishing waits for the CI checks](0010-publishing-waits-for-the-ci-checks.md): Accepted
- [0011. Trivy policy: fix first, exceptions expire](0011-trivy-policy-fix-first-exceptions-expire.md): Accepted
- [0012. Branches and pull requests, merged by the owner](0012-branches-and-pull-requests-merged-by-the-owner.md): Superseded by 0023
- [0013. Monitoring as its own Compose project, on a 4 GB server](0013-monitoring-as-its-own-compose-project-on-a-4-gb-server.md): Accepted
- [0014. Decisions are recorded as ADRs and reviewed against REVIEW.md](0014-adrs-and-review-policy.md): Accepted
- [0015. Multi-PR product work follows the ai-sdlc stages](0015-ai-sdlc-for-multi-pr-work.md): Accepted
- [0016. Design principles are enforced in CI, strict where met and as a ceiling where not](0016-enforce-design-principles-in-ci.md): Accepted
- [0017. Repositories own the queries, and tenant scope is a required argument](0017-repositories-own-queries-and-tenant-scope.md): Accepted
- [0018. Function length, nesting, parameters, cognitive complexity and copied code are limited in CI](0018-limit-function-length-and-related-smells.md): Accepted
- [0019. Images are built alongside the checks and given their real tags only after the checks pass](0019-images-are-built-with-the-checks-and-tagged-after-them.md): Proposed
- [0020. One seat-based plan, with credits held in a wallet for each seat](0020-seat-based-plan-with-per-seat-credit-wallets.md): Accepted
- [0021. Payments go through a provider interface, and ChannelOps owns the subscription logic](0021-payments-go-through-a-provider-interface.md): Accepted
- [0022. The worker starts scheduled api jobs through an internal route](0022-the-worker-starts-scheduled-api-jobs-through-an-internal-route.md): Accepted
- [0023. The assistant merges a pull request once the checks pass](0023-the-assistant-merges-a-pull-request-once-the-checks-pass.md): Accepted
- [0024. Tenant isolation is enforced in the application, and database row-level security is not relied on](0024-tenant-isolation-is-enforced-in-the-application.md): Accepted
- [0025. The database enforces tenant isolation for customer requests, behind a switch](0025-database-enforced-tenant-isolation.md): Proposed
- [0026. Images are published only when a release tag is pushed](0026-images-are-published-only-for-a-release-tag.md): Proposed
- [0027. A send fixes its recipients when it is approved, and the worker sends to exactly those](0027-a-send-fixes-its-recipients-when-it-is-approved.md): Accepted
- [0028. What belongs to a Space is decided by its own Space or by its channel's Spaces, checked in the api](0028-space-scoping-rule.md): Accepted
- [0029. Seats are the only plan, there is no Enterprise tier](0029-seats-are-the-only-plan.md): Accepted
- [0030. Every list that can grow is read one page at a time, and a test enforces it](0030-lists-are-read-one-page-at-a-time.md): Accepted
- [0031. A single-use link can connect a Slack workspace without a ChannelOps login](0031-single-use-link-can-connect-a-slack-workspace.md): Accepted
- [0032. A test channel needs no audience; a live channel still needs at least one](0032-a-test-channel-needs-no-audience.md): Accepted
- [0033. An organisation can have several bots and apps per platform, a channel can be reached by more than one, and a bot or app is checked before it sends](0033-a-channel-can-be-reached-by-several-bots-and-apps.md): Accepted
- [0034. An own Slack app or Telegram bot keeps its own name and picture unless a look is set on purpose](0034-an-own-slack-app-or-telegram-bot-keeps-its-own-name-and-picture.md): Accepted
- [0035. A migration can opt out of the transaction, for index work only](0035-a-migration-can-opt-out-of-the-transaction.md): Accepted
- [0036. Email goes through a provider interface, and a domain records which provider holds it](0036-email-goes-through-a-provider-interface.md): Accepted
- [0037. Email receiving is an optional provider part, and a reply address names its conversation](0037-email-receiving-is-a-provider-part-and-replies-name-their-conversation.md): Accepted
- [0038. An email design is stored as data and rendered once by us, with MJML](0038-an-email-design-is-data-rendered-once-by-us.md): Accepted
- [0039. Amazon SES adapter: one tenant per organisation, and received mail lands in S3 before the api reads it](0039-amazon-ses-adapter-tenant-per-organisation-and-s3-landing.md): Accepted
- [0040. The api and worker reach SES with a scoped access key, not the server's role](0040-ses-credentials-for-the-containers-are-a-scoped-access-key.md): Accepted
- [0041. Email sending is limited per domain, can be paused per organisation, and needs a stated consent](0041-email-sending-limits-pause-and-consent.md): Accepted
- [0042. Discord replies and reactions arrive over a Gateway connection kept by its own small process](0042-discord-gateway-runs-as-its-own-small-process.md): Accepted
- [0043. WhatsApp linked-phone sessions run as their own small process, behind one engine interface and staff-set limits](0043-whatsapp-linked-phone-sessions-run-as-their-own-process-behind-staff-limits.md): Accepted
- [0044. Linked WhatsApp media is uploaded once per number and kind and its pointers are cached, and link previews are fetched by our own guarded code](0044-linked-whatsapp-media-is-uploaded-once-per-number-and-kind-and-cached.md): Accepted
- [0045. The WhatsApp Cloud route sends a short notice template first and the full text when the partner replies](0045-whatsapp-cloud-sends-a-notice-template-then-the-full-text-on-reply.md): Accepted
- [0046. The Sako brand replaces the ChannelOps look](0046-sako-brand-replaces-the-channelops-look.md): Accepted
