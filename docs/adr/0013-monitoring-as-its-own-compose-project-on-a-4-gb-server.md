# 0013. Monitoring as its own Compose project, on a 4 GB server

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 13)

## Context
a separate project means `docker compose up --remove-orphans` in the app project can never remove it and a failing monitor can never block or roll back a release. The stack needs roughly 0.7 to 1 GB next to the apps, which a 2 GB server cannot give. The role validates every settings file with the tool's own checker before it starts anything.

## Decision
Prometheus, Alertmanager, Node Exporter, a blackbox prober, Loki, Alloy and Grafana run as an **optional, separate Compose project** (`/opt/channelops/monitoring`, Ansible role `monitoring`), on a `t4g.medium` (4 GB). Grafana is the only part published (HTTPS, its own login); everything else is bound to `127.0.0.1`. Alerts go by email through the SMTP settings in the vault.

## Consequences
About 0.27 USD more a day while running. Alloy mounts the Docker socket, and `:ro` does not limit the Docker API, so whoever takes over that container could start containers on the host: **accepted** (a read-only socket proxy would remove it at the cost of another image). Logs are scrubbed by patterns (passwords, tokens, bearer credentials, bot and Slack tokens, OAuth and session values, connection-string passwords, emails, the last number of IPv4 client addresses in nginx lines), but IPv6 addresses, addresses inside container logs and personal data without a pattern (names) are not removed. Retention is 7 days for metrics (1 GB cap) and logs.
