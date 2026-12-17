# Architecture and trust boundaries

One page that shows what runs where, who can reach what, where the secrets and the state live, and why the
tools are split the way they are. It serves learning goal 3 (connected delivery phases) and backlog item DEV-006.
Everything here describes what is built today. What is not built is listed at the end.

Scope: this is the **AWS deployment built for the course**. `CLAUDE.md` lists Railway as the product's intended deployment
platform; this page does not decide which one production uses.

**Contents:** [Picture](#the-picture) · [Parts](#the-parts) · [Public and private](#public-versus-private) · [Secrets](#how-secrets-flow) · [Data and state](#data-and-state) · [Why this split](#why-three-tools) · [Not built](#not-built-yet)

---

## The picture

```mermaid
flowchart LR
    dev([Developer]) -->|branch, PR, merge| gh[GitHub: repo and Actions]
    gh -->|build and test, then publish| ghcr[(GHCR: four images)]

    subgraph aws[AWS ap-south-1, one VPC, one public subnet]
        sg{{Security group: 22 from admin IP, 80 and 443 from anywhere}}
        subgraph vm[One Arm server, Ubuntu]
            ng[nginx: HTTPS, reverse proxy]
            subgraph dc[Docker Compose]
                web[web 3000]
                adm[admin 3002]
                api[api 3001]
                wk[worker]
                rd[(redis)]
            end
            ng --> web
            ng --> adm
            ng --> api
            api --> rd
            wk --> rd
            subgraph mon[Monitoring, optional, own Compose project]
                gf[Grafana]
                pm[Prometheus + Node Exporter + Blackbox]
                lk[Loki + Alloy]
                am[Alertmanager]
            end
            ng -->|grafana host, HTTPS and login| gf
            gf --> pm
            gf --> lk
            pm --> am
        end
        sg --- ng
    end

    user([Browser]) -->|HTTPS 443| sg
    admin([Operator laptop]) -->|SSH 22, key only| sg
    ghcr -->|docker pull, read token| vm
    api -->|TLS, transaction pooler| db[(Supabase Postgres, Paris)]
    wk -->|TLS| db
    le[Let's Encrypt] -.->|certificate on port 80 challenge| ng
    dns[Namecheap DNS, set by hand] -.->|three A records| sg
    tf[Terraform] -->|creates and destroys| aws
    tf -.->|state| s3[(S3 bucket: state and lock)]
    ans[Ansible] -->|SSH: configure, deploy, migrate, smoke test| vm
    am -->|SMTP| mail[Email, for example Gmail]
```

Solid lines are traffic or actions. Dotted lines are one-off or manual links. web, admin and api listen on
`127.0.0.1` only. Redis publishes no port at all. The optional Redis UI (off by default, behind nginx) is not drawn. The monitoring
box is only there when `channelops_monitoring_enabled` is true, and then Grafana needs a fourth DNS record (`grafana.`).

### How monitoring connects to the application

The application is never wired to Grafana. Small programs collect data, two databases keep it, and Grafana only reads them.

```mermaid
flowchart LR
    subgraph watched[Watched]
        c[Containers: web, admin, api, worker, redis]
        nl[nginx log files]
        h[The server: CPU, memory, disk]
        hp[Health pages of api, web, admin]
    end
    c -->|container logs| al[Alloy: removes secrets, adds labels]
    nl --> al
    al -->|push| lk[(Loki: log lines, 7 days)]
    h --> ne[Node Exporter]
    hp --> bb[Blackbox prober]
    ne -->|pulled every 30 s| pm[(Prometheus: numbers, 7 days, 4 alert rules)]
    bb -->|pulled every 30 s| pm
    pm -->|rule fires| am[Alertmanager] -->|SMTP| mail[Email: alert and resolved]
    lk --> gf[Grafana: 2 dashboards]
    pm --> gf
    gf -->|HTTPS and a login, via nginx| you([You])
```

- **Prometheus** keeps numbers over time (is it up, how loaded). **Loki** keeps log lines (what did it say). Grafana stores no data of its own.
- Only Grafana is public. Prometheus, Alertmanager, Loki and Alloy listen on `127.0.0.1` (use an SSH tunnel).
- The application exposes no metrics of its own, so Prometheus knows whether a service answers, not what happens inside it.
- First live run (2026-11-28): the alert fired 2 min 46 s after the API was stopped and cleared 46 s after the restart. See
  [EVALUATION.md](EVALUATION.md).

## The parts

| Part | What it does | Where it runs |
| ---- | ------------ | ------------- |
| GitHub Actions | Runs the checks (tests, typecheck, Trivy, secret scan). Builds four images and publishes them only if the checks pass | GitHub |
| GHCR | Stores the images (web, admin, api, worker), by release tag and digest | GitHub |
| Terraform | Creates the network, firewall, key pair, server and an Elastic IP (optional, and a new address on every rebuild), and destroys them | Your laptop, state in S3 |
| Ansible | Installs Docker and nginx, gets certificates, writes secrets, runs migrations, starts the release, smoke-tests it | Your laptop, over SSH |
| nginx | The only public listener. Terminates HTTPS, routes by hostname, rate-limits `/api/auth/` | The server |
| Monitoring (optional) | Prometheus, Alertmanager, Node Exporter, blackbox probes, Loki, Alloy and Grafana. Grafana is published over HTTPS with its own login; the rest listens on `127.0.0.1` | The server, in a separate Compose project |
| Docker Compose | Runs web, admin, api, worker and Redis, in a fixed start order, with health checks | The server |
| Supabase Postgres | The database. Not managed by this project | Paris (`eu-west-3`) |
| Namecheap | DNS for `app.`, `admin.` and `api.channelops.gatrevo.com` (and `grafana.` when monitoring is on). Records are copied in by hand | Registrar |

## Public versus private

| What | Who can reach it | How it is enforced |
| ---- | ---------------- | ------------------ |
| nginx on 80 and 443 | Anyone | Security group allows `0.0.0.0/0` on these two ports. Port 80 only answers the certificate challenge and redirects to HTTPS |
| SSH on 22 | Only the admin IP (`admin_cidr_blocks`), key login | Security group rule per address. A VPN or tunnel changes that address |
| web 3000, admin 3002, api 3001 | Only nginx on the same machine | Containers publish on `127.0.0.1` only, and the security group has no rule for these ports |
| Grafana (when monitoring is on) | Anyone who can sign in, over HTTPS only | nginx publishes it on 443 with a rate limit; over plain HTTP it answers 404. No anonymous access, no sign-up |
| Prometheus, Alertmanager, Loki, Alloy | Only the server itself (use an SSH tunnel) | Bound to `127.0.0.1` |
| Redis | Only the containers on the Compose network | Not published at all (the optional Redis UI is behind HTTPS, a password and an allowlist, and is off by default) |
| Database | The api and worker, and the migration step, from the server | Two Supabase addresses in the vault: the transaction pooler (port 6543) for the running services, and the session pooler (port 5432) used only by the migrate step. The app turns off prepared statements for the transaction pooler (decision 8). Traffic leaves the server over TLS |

The server (Mumbai) and the database (Paris) are in different regions, so every database call crosses continents. The
readiness check, which makes several, was measured at about 228 ms (an upper bound for a few queries). Customer data lives
in Supabase in Paris (`eu-west-3`). See decision 2 in [DECISIONS.md](DECISIONS.md) and the Region section of
[REFERENCE.md](REFERENCE.md).

Outbound traffic from the server is open on purpose (it must reach GHCR, Let's Encrypt, Supabase, package mirrors and the services the api and worker call).
This is the one accepted Trivy exception, reviewed on 2026-12-17 and valid to 2027-06-30 (issue #83).

## How secrets flow

1. Secret values live in an **encrypted Ansible vault** on the operator's laptop. They are never in Git.
2. At deploy time Ansible renders **one env file per service** on the server, containing only what that service needs.
   The directory is root-only (mode 0700), which is why recovery commands on the host need `sudo`.
3. The GitHub token that lets the server pull images is also in the vault and has only `read:packages`.
4. Values that are baked into the web and admin images at build time (such as the public API address) come from GitHub
   repository variables and are public by design. Nothing secret goes in a `NEXT_PUBLIC_*` variable.
5. Secrets are never printed: the tasks that handle them run with `no_log`.

## Data and state

| What | Where | Survives a destroy? |
| ---- | ----- | ------------------- |
| Application data (users, announcements) | Supabase Postgres, Paris | Yes, it is outside the stack |
| Queued jobs | Redis volume `redis-data` on the server disk | No, deleted with the server (they are only job queues) |
| Terraform state and lock | Private, versioned, encrypted S3 bucket, created by hand | Yes. It is removed only at the end of the course |
| Certificates | On the server disk | No. Each rebuild issues new ones. Let's Encrypt allows 5 identical certificates (the same names) a week: see its [rate limits](https://letsencrypt.org/docs/rate-limits/) |
| Images | GHCR | Yes |
| The release record (`.env`, `.env.previous`) | On the server disk | No |

## Why three tools

- **Terraform** is good at "what exists": it tracks resources, shows a plan before changing anything, and destroys
  cleanly.
- **Ansible** is good at "what is configured": the same playbook can be run again and changes nothing when nothing is
  wrong (second run `changed=0`).
- **Docker Compose** describes the services the same way locally and on the server.

They do not talk to each other, so two values move by hand after every rebuild: the DNS records and the server address in
`hosts.ini`. See decision 3 in [DECISIONS.md](DECISIONS.md) and the measurements in [EVALUATION.md](EVALUATION.md).

## Not built yet

- **Monitoring is optional and was built last** (decision 13). It has run once on a server (2026-11-28, see EVALUATION.md), so it has no track record yet. Without
  `channelops_monitoring_enabled` you read `docker compose logs` and `/health/ready`. Not built: a socket proxy for Alloy (it holds the Docker socket, an accepted risk),
  and alert routes beyond one email address.
- **Automated deployment.** The deploy is run by hand (DEV-029).
- **Automatic rollback.** The previous settings are kept, but there is no rollback command (DEV-031).
- **DNS automation** (DEV-058) and **customer sub-domains** (they need a wildcard record and certificate).
