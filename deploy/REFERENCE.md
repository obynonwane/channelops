# ChannelOps deployment: reference

Background and detail for [README.md](README.md). Read the README first; come here when you need to know why.

**Contents:** [Cost and sizing](#cost-and-sizing) · [Region](#region) · [Image, size and limits](#image-size-and-limits) · [Demo domain](#demo-domain) · [Guarantees](#what-the-cloud-setup-guarantees) · [Secrets per service](#secrets-per-service) · [Addresses baked into images](#addresses-baked-into-the-images) · [nginx and HTTPS](#nginx-and-https) · [Migrations and rollback](#migrations-and-rollback) · [Worker and Redis](#worker-shutdown-and-redis) · [Redis UI](#redis-ui) · [Data and backups](#data-and-backups) · [Terraform state](#terraform-state) · [Things that can bite](#things-that-can-bite) · [Open decisions](#open-decisions)

---

## Cost and sizing

This is **not free**. One `t4g.small` server (2 vCPU Graviton, 2 GB memory) in Mumbai costs roughly:

+------------------------------------------+------------------------------------------------+
| Item                                     | About                                          |
+==========================================+================================================+
| Server, `t4g.small`                      | 8 USD a month (0.0112 USD an hour)             |
+------------------------------------------+------------------------------------------------+
| Elastic IP (AWS bills every public IPv4) | 3.6 USD a month                                |
+------------------------------------------+------------------------------------------------+
| 40 GB encrypted disk                     | 3 USD a month                                  |
+------------------------------------------+------------------------------------------------+
| Data out                                 | free for the first 100 GB a month, then per GB |
+------------------------------------------+------------------------------------------------+

It is billed by the hour, so a demo of a few days costs a few dollars. Prices are from AWS's own list of 2026-11-23: confirm in the AWS pricing calculator.

Sources (official AWS pricing pages, checked 2026-11-23): EC2 on-demand https://aws.amazon.com/ec2/pricing/on-demand/ ,
public IPv4 and VPC https://aws.amazon.com/vpc/pricing/ , EBS https://aws.amazon.com/ebs/pricing/ .

Why this size:
- The four apps use about 0.6 GB; with Redis, nginx and the OS about 1.2 GB.
- Ansible adds a 2 GB swap file as a safety net.
- Move to `t4g.medium` (4 GB) if `docker stats` shows memory pressure. `t4g.micro` (1 GB) is too small.
- CPU credits are set to `standard`, so a busy server slows down instead of being billed extra.

Setting `budget_alert_email` in `terraform.tfvars` would create an email alert at 80% of actual spend and at 100% of forecast spend against `monthly_budget_usd`. It is **optional and was deliberately not configured** (owner decision, 2026-11-28): spending is controlled by destroying the server after every run.

## Region

Default `ap-south-1` (Mumbai), the cheapest region for this server type. It is on by default in every account.

**Trade-off:** your Supabase database is in Paris (`eu-west-3`). Measured on 2026-11-28: the readiness check, which runs
several checks (database, migrations and Redis), takes about 228 ms against 2 ms for a plain health check. That is the
cost of those checks together, **not** one query, so it is an upper bound. The earlier estimate of 120 to 150 ms per
query is not confirmed, and a single `SELECT 1` from Mumbai is still to be measured before deciding on `eu-west-3`.
For about 5 USD a month more, set `region = "eu-west-3"` in `terraform.tfvars` to put the server next to the database.

## Image, size and limits

+----------------+-----------------------------------------------------------------------------------------------------+
| Item           | Value                                                                                               |
+================+=====================================================================================================+
| Operating      | Ubuntu 24.04 LTS, arm64, looked up from Canonical's public SSM parameter (`ubuntu_version` in       |
| system         | `terraform/variables.tf`)                                                                           |
+----------------+-----------------------------------------------------------------------------------------------------+
| Server         | `t4g.small`: 2 vCPU Graviton, 2 GB memory (measured use at rest about 0.9 GB with swap unused)      |
+----------------+-----------------------------------------------------------------------------------------------------+
| Disk           | 40 GB gp3, encrypted (root volume; holds images, logs and the Redis volume; no database runs here)  |
+----------------+-----------------------------------------------------------------------------------------------------+
| Arm            | All four images are built for amd64 and arm64 and run on the Graviton server                        |
| compatibility  |                                                                                                     |
+----------------+-----------------------------------------------------------------------------------------------------+
| Account limit  | Checked 2026-11-28: *Running On-Demand Standard (A, C, D, H, I, M, R, T, Z) instances* is **16      |
|                | vCPU** in `ap-south-1`; the stack uses 2                                                            |
+----------------+-----------------------------------------------------------------------------------------------------+
| Capacity       | Another availability zone (`availability_zone_index`), then another region (`eu-west-3`); see the   |
| fallback       | runbook for the capacity error                                                                      |
+----------------+-----------------------------------------------------------------------------------------------------+

Spending above the agreed budget is a separate decision (see "Cost and sizing" above and DECISIONS.md, decision 1).

## Demo domain

The demo uses a deletable prefix of a domain that already hosts another product, so nothing existing is touched:

- Web, admin, API: `app.channelops.gatrevo.com`, `admin.channelops.gatrevo.com`, `api.channelops.gatrevo.com`
- Observability needs **no new domain**, only one more subdomain of the same prefix, and only for Grafana:
  `grafana.channelops.gatrevo.com` (A record, same IP, TTL 1 min). It gets its own Let's Encrypt certificate,
  which is optional: if it cannot be issued, the release still goes through and Grafana is simply not published.
- Prometheus, Alertmanager, Loki, Alloy and Node Exporter need **no DNS**: they listen on 127.0.0.1 only and are reached through an SSH tunnel.
- With `channelops_tls_enabled: false` (HTTP-only) no Grafana record is needed either: nginx answers 404 for it and you use
  `ssh -L 3003:127.0.0.1:3003 ubuntu@<ip>` and open `http://localhost:3003`.
- GitHub Variables: `PUBLIC_API_URL=https://api.channelops.gatrevo.com`, `PUBLIC_BASE_DOMAIN=channelops.gatrevo.com`
- If you use Resend for email, verify `channelops.gatrevo.com`, not the parent domain.
- To delete it later: remove the `*.channelops` A records, destroy the server, and use the real domain for the next build.

Customer sub-sites such as `acme.channelops.gatrevo.com` do **not** work yet. They need a wildcard DNS record,
a wildcard certificate and extra nginx configuration, none of which is built.

## What the cloud setup guarantees

- **Fixed versions.** The server needs an explicit release tag (optionally with a `sha256` digest). `latest` is refused.
- **Migrations are a separate step.** A one-shot `migrate` container runs first. If it fails, no running container is replaced.
- **Real readiness.** `GET /health/ready` is 200 only when the database answers, every migration is applied and Redis answers.
- **Start order.** migrate, then api (healthy), then worker, web and admin. `docker compose up --wait` fails the deploy if one never becomes healthy.
- **No public app ports.** Containers listen on `127.0.0.1` only. nginx is the only public listener (80 and 443). SSH is open only to your IP.
- **Least secrets.** Each service gets its own env file with only what it uses.

## Secrets per service

Ansible writes `/opt/channelops/env/<service>.env` (mode 0600) on the server from `vault.yml`.

+-------------------------------------------------------------------------------+---------+-----+--------+-----+-------+
| Secret                                                                        | migrate | api | worker | web | admin |
+===============================================================================+=========+=====+========+=====+=======+
| `DATABASE_URL`                                                                | yes     | yes | yes    |     |       |
+-------------------------------------------------------------------------------+---------+-----+--------+-----+-------+
| `BETTER_AUTH_SECRET`, `BYOK_ENCRYPTION_KEY`                                   |         | yes | yes    |     |       |
+-------------------------------------------------------------------------------+---------+-----+--------+-----+-------+
| `ADMIN_JWT_SECRET`                                                            |         | yes |        |     | yes   |
+-------------------------------------------------------------------------------+---------+-----+--------+-----+-------+
| `SUPER_ADMIN_PASSWORD`                                                        |         |     |        |     | yes   |
+-------------------------------------------------------------------------------+---------+-----+--------+-----+-------+
| `ANTHROPIC_API_KEY`, `RESEND_API_KEY`                                         |         | yes | yes    |     |       |
+-------------------------------------------------------------------------------+---------+-----+--------+-----+-------+
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` (SES only; via                   |         | yes | yes    |     |       |
| `vault_*_extra_env`)                                                          |         |     |        |     |       |
+-------------------------------------------------------------------------------+---------+-----+--------+-----+-------+

- Amazon SES needs `ses_region`, `ses_sns_topic_arns`, `ses_events_topic_arn` and `ses_inbound_bucket` in `main.yml` (not secret) and an
  access key in both extra-env lists. The containers cannot read the server's own AWS role (hop limit 1). The whole setup is in `ses/README.md`.
- `REDIS_URL` is not a secret: compose sets it to `redis://redis:6379` for api and worker.
- Other integration secrets (Slack, storage, push keys) go into `vault_api_extra_env`. Worker-only keys go into `vault_worker_extra_env`.
- Empty values are left out of the files.
- **Two database addresses.** `vault_database_url` is the Supabase transaction pooler (port 6543), used by the running services.
  `vault_migration_database_url` is the session pooler (port 5432), used only by the migrate step.
  The app disables prepared statements (`prepare: false`) because the transaction pooler stalls under concurrent queries without that.
  The pools close idle connections after 20 seconds and give up opening a new one after 10 (`DB_IDLE_TIMEOUT_SECONDS`, `DB_CONNECT_TIMEOUT_SECONDS`), so a connection the pooler dropped is not kept. postgres.js retires each connection after 30 to 60 minutes, chosen at random; `DB_MAX_LIFETIME_SECONDS` sets a fixed age instead. If `/health/ready` shows `database timed out`, save `docker logs` before restarting the api.
  **Connection budget.** The api main pool opens up to 10 connections, the api tenant pool up to `TENANT_POOL_MAX` (10 if unset),
  the worker pool up to 10, and each migration run 1: at most 30 server connections plus the migrate step. Compare that with the
  pooler's client-connection limit in the Supabase dashboard (the app cannot read it).
  **Query time limit.** The app sets none: the transaction pooler ignores a limit sent at connection start (checked on the test
  database, where the role's own limit is 2 minutes). To use another limit, run `ALTER ROLE <app role> SET statement_timeout = '30s';` in the
  Supabase SQL editor; use a role other than the migrate step's, or the migrations will be cut too.
  **When `/health/ready` fails** the api logs one line, `[ready] database sessions: ... ; longest running Ns; pool max N`, or
  `[ready] could not read database sessions`. It counts this database's sessions by state (at most one look every 30 seconds, and the answer does not wait for it); a long `longest running` points
  to a stuck query or a transaction left open, and many `idle in transaction` to a request that never finished; Supabase may show only this role's sessions.

## Addresses baked into the images

Next.js writes `NEXT_PUBLIC_*` values into the browser code when the image is **built**. They cannot change afterwards.
They come from GitHub repository **Variables** (not secrets):

+----------------------+------------------------------------------------+----------+
| Variable             | Used for                                       | Required |
+======================+================================================+==========+
| `PUBLIC_API_URL`     | every browser call to the API                  | yes      |
+----------------------+------------------------------------------------+----------+
| `PUBLIC_BASE_DOMAIN` | telling customer sub-sites from custom domains | yes      |
+----------------------+------------------------------------------------+----------+
| `PUBLIC_APP_NAME`    | branding                                       | no       |
+----------------------+------------------------------------------------+----------+

- Set them **before** you tag a release. Each tag keeps the values it was built with.
- The web, admin, worker and Redis hostnames are **not** baked in. They are runtime settings in Ansible and nginx.
- A manual workflow run can override the first two through its inputs.

Why there is both a base domain and a web domain: the base domain (`channelops.gatrevo.com`) is the root for customer sub-sites,
and the web domain (`app.channelops.gatrevo.com`) is the one hostname where the web app is served and where its certificate is issued.

## nginx and HTTPS

- nginx gets one Let's Encrypt certificate per hostname, using port 80 for the challenge.
- HTTP redirects to HTTPS. HSTS is on. Unknown hostnames get no answer.
- `/api/auth/` is rate limited at nginx as well as in the API.
- nginx overwrites `X-Forwarded-For` with the real client address, and the API trusts that header for per-IP rate limits.
- Not covered: wildcard certificates for customer sub-sites and customers' own domains.

## Migrations and rollback

**How migrations run.** Plain SQL files in the API image, applied in order, each in a transaction, recorded in `schema_migrations`.
A migration that waits for a lock gives up after 10 seconds and tries again, up to 6 tries with a 5 second pause (about 85 seconds at worst), printing `waiting <version>` each time. If it never gets the lock the run fails, changes nothing, and names the sessions that have had a transaction open for over 5 seconds (only those this database role can see). `-- NO TRANSACTION` files and rollbacks do not have this limit.
To clear a session left open for hours (for example a dropped pooler connection), set `channelops_migrate_end_stuck_hours` to a number of hours of 1 or more in `deploy/ansible/group_vars/all/main.yml`. When a migration cannot get its lock, the runner then ends every session with a transaction open longer than that, prints `ended pid ...` for each, and retries at once. It is empty (off) by default; turn it off again after the release.
Migration 0142 sets two limits on the database so a stuck session cannot hold a lock for days: a transaction may sit idle for 10 minutes (`idle_in_transaction_session_timeout`) and, on PostgreSQL 17 or later, stay open for 60 minutes (`transaction_timeout`). The server ends the session and writes a `FATAL` line to the Postgres log; the api or worker sees a terminated connection on its next query, so the log line, not the app, tells you when it happened. The migration fails if the migrate role does not own the database (run the two `ALTER DATABASE ... SET` settings as the owner, then mark it applied only through a normal run). The limits apply to new connections only: after the migration restart api and worker, then check through the pooler with `SHOW idle_in_transaction_session_timeout;`. If it still shows `0`, the pooler is reusing old server connections: restart the Supabase project. A backup (`pg_dump`) or a one-off migration that needs more than 60 minutes must run `SET transaction_timeout = 0` first.
Locally the API applies pending ones on start. On the server the `migrate` container does it first.
By hand: `docker compose run --rm migrate`.

**EINs saved before they were encrypted.** Rows in `sms_registrations` written before the release that encrypts the EIN hold it as plain text.
Once that release runs with `BYOK_ENCRYPTION_KEY` set, encrypt them once per environment: `docker compose run --rm api node dist/db/encrypt-sms-eins.js`
(locally `npm run encrypt-sms-eins` in `api/`). It is safe to run again. Do not change `BYOK_ENCRYPTION_KEY` afterwards without re-saving them.

**Database-enforced tenant isolation (ADR 0025).** Migration 0095 creates the role `channelops_app`, grants it the tables and adds the
missing row-level security policies. It changes nothing for the running app until the api release that reads `TENANT_RLS` is deployed and `TENANT_RLS=on` is set. The migration stops with an error if the account running it neither owns the tables nor bypasses row-level security. Before setting it,
check on the live database, as the account in `DATABASE_URL`:
- `SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname = 'channelops_app';` returns one row with `rolbypassrls = f`.
- `SELECT pg_has_role(current_user, 'channelops_app', 'member');` returns `t`.
- If the migration printed a notice that the role was not created or granted, the account may not create roles. Run as the database owner:
  `CREATE ROLE channelops_app NOLOGIN NOBYPASSRLS; GRANT channelops_app TO <the account in DATABASE_URL>;` then re-run the grants at the end of
  `0095_tenant_rls_role.sql`.
- After setting `TENANT_RLS=on`, `GET /health/ready` shows `tenantIsolation: ok`; `fail` (503) means the role is missing, not granted to the connecting account, or has no grants.
- `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user;` shows whether the main account skips the policies (expected: it does, which is what the worker and admin routes rely on).

**First deploy on your existing database.** Three migrations were added so a fresh database can be built from migrations alone:
`0042_ensure_max_email_contacts`, `0054_legacy_max_email_contacts_cleanup`, `0055_restore_email_monthly_cap`.
On a database that already has those columns they do nothing.

- **Take a Supabase backup before the first deploy.**
- Check first: `select version from schema_migrations where version like '0055%'` should show `0055_email_contacts_separate`.

**Rolling back the code.** Set `channelops_release` to the previous tag and run `ansible-playbook site.yml --ask-vault-pass --tags app`.
Each release that changes the image settings also saves the old ones as `/opt/channelops/.env.previous` on the server.
If a deploy fails in the pull or migration step (before any container is replaced), Ansible copies that file back to
`.env`, so a later `docker compose up -d` starts the release that was running. A failure at or after the start step
leaves `.env` alone, because containers may already be replaced.

**The database does not roll back with the code.**
- One release back is safe when migrations only add things (the project rule).
- It is **not** safe if the newer release dropped or renamed a column or table, changed a type, or added a required column without a default.
- Read the migrations before every release. For a destructive one you need a fix going forward, a Supabase restore, or a `down` migration
  (read its SQL first, it can delete data): `docker compose run --rm migrate node dist/db/migrate.js down --steps 1`.

**If migrate fails during a release:** the play stops, nothing was replaced, the old version keeps serving.
Check `docker compose logs migrate` in `/opt/channelops`, fix forward in a new release and deploy again.

## Worker shutdown and Redis

- **Redis** is a container (`redis:7-alpine`) with a saved volume, so queued jobs survive restarts.
  It keeps everything (`noeviction`), is capped at 256 MB on the server, and is not reachable from outside.
  It replaced Upstash after BullMQ's constant polling used up the free 500,000 requests a month.
- **Back up the Redis volume** if queued jobs must survive losing the server.
- **Deploys:** on shutdown the worker stops taking jobs and finishes running ones for up to 110 seconds.
  Docker waits 2 minutes before forcing it. The default 10 seconds would have killed jobs.
- **A job killed mid-run is retried**, so delivery is "at least once". Processors should be safe to run twice (not audited).
- **Repeating jobs** use fixed IDs, so restarts do not duplicate them.
- **If Redis goes down:** the worker reconnects on its own. The API cannot queue jobs and `/health/ready` returns 503 meanwhile.
- The API also handles shutdown signals: it stops accepting connections and finishes requests (25 second cap).

## Redis UI

RedisInsight lets you see and delete queued jobs. It has no login of its own.

- **Locally:** starts with the stack at http://localhost:5540, bound to your machine only.
- **On the server, off by default.** To use it without publishing it:
  `docker compose --profile tools up -d redis-ui`, then `ssh -L 5540:127.0.0.1:5540 ubuntu@<ip>` and open http://localhost:5540.
- **On the server, published** at `https://redis.<domain>`: in `main.yml` set `channelops_redis_ui_enabled: true`,
  `channelops_domains.redis`, `channelops_redis_ui_user` and ideally `channelops_redis_ui_allow_cidrs`.
  In the vault set `vault_redis_ui_password` (20 or more characters). Add the DNS record, then run Ansible.
  nginx adds HTTPS, a password, an optional IP allowlist, a rate limit and `noindex`. Plain HTTP returns 404.
  The playbook refuses to enable it without HTTPS and a strong password.
- In the UI, add a database with host `redis`, port `6379`.
- Anyone who gets in can read and delete every queued job. Use the allowlist and switch it off when you do not need it.

## Data and backups

+----------------+----------------+-------------------------------------------------------------------+----------------+
| Data           | Where it lives | Backup and restore                                                | Survives a     |
|                |                |                                                                   | destroy?       |
+================+================+===================================================================+================+
| Application    | Supabase       | Backups depend on the Supabase plan: **check the dashboard        | Yes, it is     |
| data (users,   | Postgres in    | (Database, Backups) before the first deploy**, and if there are   | outside the    |
| organisations, | Paris, managed | none take your own with `pg_dump` against the session pooler URL  | stack          |
| announcements, | by Supabase    | (`pg_dump "<session pooler URL>" -Fc -f channelops.dump`). The    |                |
| confirmations) |                | first deploy applies migrations to this database. Owner: the      |                |
|                |                | repository owner                                                  |                |
+----------------+----------------+-------------------------------------------------------------------+----------------+
| Queued jobs,   | Redis volume   | **Lost on a destroy or a lost server.** Snapshot the disk or back | No             |
| including      | on the server  | up the Redis volume if queued jobs matter. Whether the worker     |                |
| sends          | disk           | rebuilds them from the database on startup was not checked        |                |
| scheduled for  | (`redis-data`) |                                                                   |                |
| a later time   |                |                                                                   |                |
| and retries    |                |                                                                   |                |
| (BullMQ        |                |                                                                   |                |
| delayed jobs)  |                |                                                                   |                |
+----------------+----------------+-------------------------------------------------------------------+----------------+
| Terraform      | Versioned,     | S3 object versions let an earlier state be restored               | Yes, until the |
| state          | encrypted S3   |                                                                   | final clean-up |
|                | bucket         |                                                                   |                |
+----------------+----------------+-------------------------------------------------------------------+----------------+
| Certificates,  | The server     | Rebuilt by Ansible from the vault and the release settings        | No, by design  |
| secrets files, | disk           |                                                                   |                |
| release record |                |                                                                   |                |
| (`.env`)       |                |                                                                   |                |
+----------------+----------------+-------------------------------------------------------------------+----------------+

**Limits.** Restoring the database means restoring a Supabase backup; no restore test into an isolated local database has been run
(DEV-039 criterion 2 is still open). Migrations have a DOWN, but a code rollback does not roll data back (see "Migrations and
rollback"). Which Supabase plan is in use, and so whether it keeps automatic backups, was not checked: the owner decided on 2026-11-28 not to check, and the risk is accepted. DEV-039 criterion 2 (the restore test) stays open; nothing has waived it.

## Terraform state

- State lives in a private, versioned S3 bucket with the S3 backend's own locking (`use_lockfile`, Terraform 1.10 or newer; no DynamoDB table).
- It holds resource IDs and your SSH public key, not application secrets. It still never goes in git.
- For a quick start with local state, remove `backend "s3" {}` from `terraform/versions.tf`. To move later, add it back and run `terraform init -migrate-state`.
- `terraform.tfvars`, `backend.hcl` and `*.tfstate` are git-ignored.

## Things that can bite

- **CPU credits.** `t4g` is burstable. Watch `CPUCreditBalance` in CloudWatch. Move to `t4g.medium` if it runs flat out.
- **Availability.** If `t4g.small` is not offered in the chosen zone, change `availability_zone_index`.
- **Backups.** Nothing backs up the server or the Redis volume. Snapshot the disk if queued jobs matter.
- **Termination protection** is on. Set `termination_protection = false`, apply, then destroy.
- **No server-side firewall.** The AWS security group is the only network gate.
- **Metadata service.** IMDSv2 is required with hop limit 1, so containers cannot read instance credentials.

## Open decisions

- The real domain and whether you want customer sub-sites (wildcard certificate, extra nginx blocks).
- A budget alert email: decided not to set one (2026-11-28); the Terraform support stays, off by default.
- Checking the Supabase plan's backup features: decided not to (2026-11-28); the risk is accepted (see PLAN.md). The advice to take a backup before the first deploy against a database (README) is unchanged.
- A Redis volume backup plan: still open (snapshot the disk if queued jobs matter).
- Whether the admin app should keep its two (empty) browser API-key settings or use the sign-in cookie only.
- Removing `DOCKER_DEFAULT_PLATFORM=linux/amd64` for local use once multi-arch images exist.

## Git arrangement

`deploy/` sits inside the ChannelOps working tree but is excluded from the main repository through `.git/info/exclude`.
It is not tracked and is not a nested repository. `.github/workflows/docker.yml` and the app code are tracked.
`deploy/.gitignore` already covers secrets and Terraform state for the day this folder gets its own repository.
