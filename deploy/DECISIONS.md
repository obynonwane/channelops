# Decision record

The engineering decisions behind the deployment, each with the reason and the trade-off, so a reader can see why it
looks the way it does. This serves learning goal 1 (engineering decisions across delivery, quality and operation).
Backlog item: DEV-044.

Format: **Decision**, **Why**, **Trade-off**. Add a new entry when a decision changes, and mark the old one
"superseded" instead of deleting it.

**Contents:** [Hosting](#1-host-on-aws-not-oracle-always-free) · [Region](#2-region-mumbai-ap-south-1) · [Tools](#3-terraform-ansible-and-compose-each-do-one-job) · [State](#4-terraform-state-in-s3-with-locking) · [Data services](#5-supabase-for-the-database-redis-as-a-container) · [IP and DNS](#6-no-reserved-ip-and-dns-done-by-hand) · [Images](#7-multi-architecture-images-pinned-by-digest) · [Pooler](#8-turn-off-prepared-statements-for-the-database-pooler) · [Fonts](#9-self-host-the-fonts) · [Gate](#10-publishing-waits-for-the-ci-checks) · [Security](#11-trivy-policy-fix-first-exceptions-expire) · [Workflow](#12-branches-and-pull-requests-merged-by-the-owner) · [Monitoring](#13-monitoring-as-its-own-compose-project-on-a-4-gb-server)

---

## 1. Host on AWS, not Oracle Always Free

- **Decision:** run on one AWS EC2 server instead of Oracle Cloud Always Free, which the original proposal assumed.
- **Why:** Oracle's free tier asks for a credit card at sign-up, and the team did not want to give card details to a
  new provider. The team already had an AWS account, so AWS needed no new sign-up and no new card details. The
  objection was to opening a new account, not to paying for the server (see the trade-off below).
- **Trade-off:** it costs money. About 0.50 USD a day while running (server about 8 USD a month, public IP about
  3.65 USD, disk about 3 USD), so the demo is destroyed after each run. The proposal's "no cloud charge" no longer holds.
- **Status:** the Oracle wording in the backlog was replaced with the AWS equivalent on 2026-11-27. The Oracle-only host firewall tasks
  were removed from the Ansible role on 2026-11-28 (DEV-053), so the playbook no longer supports Oracle images.

## 2. Region: Mumbai (`ap-south-1`)

- **Decision:** `ap-south-1`.
- **Why:** it is the cheapest region for this server type, and it is enabled by default in every account.
- **Trade-off:** the Supabase database is in Paris (`eu-west-3`). Measured on 2026-11-28: the readiness check (which
  checks the database, migrations and Redis) takes about 228 ms against 2 ms for a plain health check. That is
  an upper bound on the cost of a few queries, not a per-query figure, so a single `SELECT 1` is still to be
  measured. Pages that run several queries in a row feel slower. Moving the server to `eu-west-3`
  costs about 5 USD a month more and removes the gap.

## 3. Terraform, Ansible and Compose each do one job

- **Decision:** Terraform creates the infrastructure, Ansible configures the server, and Docker Compose runs the services.
- **Why:** each tool is good at one thing. Terraform tracks what exists and can destroy it cleanly. Ansible is
  repeatable and safe to run again. Compose describes the services the same way locally and on the server.
- **Trade-off:** three tools to learn and explain, and they do not talk to each other. Ansible reads its server
  address from `inventory/hosts.ini`, which must be updated by hand after every rebuild. If it is not, Ansible
  tries the old address and fails with the same "Operation timed out" message as a firewall problem.

## 4. Terraform state in S3 with locking

- **Decision:** keep Terraform's state in a private, versioned, encrypted S3 bucket with native locking
  (`use_lockfile`), created by hand once.
- **Why:** state held only on a laptop is lost with the laptop, and two runs at once could corrupt it. This
  replaces the Oracle Resource Manager plan in the proposal.
- **Trade-off:** the bucket is created outside Terraform, so `terraform destroy` does not remove it. It must be
  deleted by hand at the very end (see "Final clean-up" in the README).

## 5. Supabase for the database, Redis as a container

- **Decision:** keep Supabase as the database, and run Redis as a container on the same server.
- **Why:** the application already uses Supabase, and moving data was out of scope. Redis only holds job queues.
- **Trade-off:** Redis data does not survive a destroy, and migrations run against a database outside our
  control, so a Supabase backup is recommended before the first deploy.

## 6. No reserved IP, and DNS done by hand

- **Decision:** the Elastic IP is created and destroyed with the stack, and the DNS records are copied into
  Namecheap by hand after each `apply`. `terraform output -raw dns_records` prints exactly what to paste.
- **Why:** AWS bills every public IPv4 address by the hour, so reserving one between runs would add about
  0.12 USD a day while nothing is running, and copying three records takes a minute.
- **Trade-off:** every rebuild has a new IP, so DNS and `hosts.ini` must be updated each time, and the demo
  includes a wait for DNS to spread (set a short TTL).

## 7. Multi-architecture images, pinned by digest

- **Decision:** build amd64 and arm64 images in GitHub Actions, push them to GHCR, and deploy by release tag plus
  image digest.
- **Why:** the server is an Arm (Graviton) machine and developers use Apple Silicon. A digest pins the exact
  bytes, so a tag cannot change under a deploy.
- **Trade-off:** arm64 builds run under emulation and are slow when the web and admin images rebuild (up to about
  22 minutes). The browser-facing API address is baked into the web and admin images at build time, so the
  repository variables must be right before tagging.

## 8. Turn off prepared statements for the database pooler

- **Decision:** `prepare: false` on the database clients in the api and worker.
- **Why:** Supabase's transaction pooler stalls with named prepared statements when queries run at the same time.
  This was reproduced and fixed before the first deploy.
- **Trade-off:** a small loss of query efficiency.

## 9. Self-host the fonts

- **Decision:** load the fonts from npm packages (`@fontsource-variable/*`) instead of downloading them from Google
  during the build.
- **Why:** the web image build failed twice in CI because Google Fonts timed out, then returned a response the
  loader could not read.
- **Trade-off:** the fonts are part of the app and served from our own server.

## 10. Publishing waits for the CI checks

- **Decision:** the publish workflow runs the `ci` checks first and builds images only if they pass. There is no
  switch to skip them.
- **Why:** before this, a failing test could not stop a release. This was shown working both ways: a planted
  failing test blocked a publish, and a clean push published.
- **Trade-off:** a flaky check delays a release until the failed jobs are re-run. For an urgent release blocked by
  a new advisory, the route is a reviewed, time-boxed exception (see decision 11), not a skip. GitHub cannot block
  merges on a red check on a private repository on the free plan, so the rule against merging red is by agreement.

## 11. Trivy policy: fix first, exceptions expire

- **Decision:** the scan blocks on any CRITICAL or HIGH finding that has a fix, and on any secret. An accepted
  finding goes in `.trivyignore.yaml` with a reason, an owner and an expiry date.
- **Why:** blocking everything blindly gets ignored. The first scan found four critical remote-code-execution
  advisories in the admin app, which were fixed by upgrading, not ignored.
- **Trade-off:** one exception exists (the server's outbound traffic is open on purpose, because it must reach
  GitHub, Let's Encrypt, Supabase and Redis). It expires on 2026-12-31 and must be reviewed (DEV-056), or every
  release is blocked after that date.

## 12. Branches and pull requests, merged by the owner

- **Decision:** every change is a branch and a pull request, checked by CI and `/code-review`, and merged by the
  repository owner. Nothing is pushed to `main` directly.
- **Why:** pushing to `main` publishes images. The pull request is where the checks and the review evidence live.
- **Trade-off:** with one developer there is no second human reviewer, and branch protection is not available on a
  private free-plan repository, so the rule works by agreement. The review record (findings and what was done
  with each) is kept in `EVALUATION.md`.

## 13. Monitoring as its own Compose project, on a 4 GB server

- **Decision:** Prometheus, Alertmanager, Node Exporter, a blackbox prober, Loki, Alloy and Grafana run as an **optional, separate Compose
  project** (`/opt/channelops/monitoring`, Ansible role `monitoring`), on a `t4g.medium` (4 GB). Grafana is the only part published
  (HTTPS, its own login); everything else is bound to `127.0.0.1`. Alerts go by email through the SMTP settings in the vault.
- **Why:** a separate project means `docker compose up --remove-orphans` in the app project can never remove it and a failing monitor can never
  block or roll back a release. The stack needs roughly 0.7 to 1 GB next to the apps, which a 2 GB server cannot give. The role validates every settings file
  with the tool's own checker before it starts anything.
- **Trade-off:** about 0.27 USD more a day while running. Alloy mounts the Docker socket, and `:ro` does not limit the Docker API, so whoever takes
  over that container could start containers on the host: **accepted** (a read-only socket proxy would remove it at the cost of another image). Logs are
  scrubbed by patterns (passwords, tokens, bearer credentials, bot and Slack tokens, OAuth and session values, connection-string passwords, emails, the
  last number of IPv4 client addresses in nginx lines), but IPv6 addresses, addresses inside container logs and personal data without a pattern (names)
  are not removed. Retention is 7 days for metrics (1 GB cap) and logs.
