# Demo runbook: deploying ChannelOps from scratch

The video shows the deployment process, not the website. Everything below is in the order you
do it on camera. Commands are copy-paste. Timings are measured in rehearsal trial 2 (2026-11-28, see [EVALUATION.md](EVALUATION.md)).

Step-by-step detail lives in [README.md](README.md). This file is the script.

---

## The story in one minute (say this first)

1. **GitHub Actions** builds four container images and publishes them to GHCR. Nothing is built on the server.
2. **Terraform** creates the infrastructure on AWS: network, firewall, one Arm server, one fixed IP.
3. **Namecheap**: you point three names at that IP.
4. **Ansible** configures the server: Docker, nginx, HTTPS certificates, secrets, database migrations, start the app.
5. **Smoke checks** prove it works. Then destroy it so it stops costing money.

Why two tools: Terraform builds the machine. Ansible sets up what runs on it.

### Target timeline (from trial 2)

+---------------------------------------------------+-------------+----------------------------------+
| Step                                              | Takes       | On camera                        |
+===================================================+=============+==================================+
| 2. `terraform apply`                              | 41 s        | yes                              |
+---------------------------------------------------+-------------+----------------------------------+
| 3. DNS spreads (TTL 1 minute)                     | 2 min 45 s  | yes, explain Ansible meanwhile   |
+---------------------------------------------------+-------------+----------------------------------+
| 5. Ansible, first run                             | 5 min       | yes, narrate the roles           |
+---------------------------------------------------+-------------+----------------------------------+
| 6. Ansible, second run: `changed=0`               | 1 min 40 s  | yes, the "safe to repeat" moment |
+---------------------------------------------------+-------------+----------------------------------+
| 7. Outside smoke check                            | 5 s         | yes                              |
+---------------------------------------------------+-------------+----------------------------------+
| 8. Failure demo (optional): stop the api, recover | about 1 min | yes, if time allows              |
+---------------------------------------------------+-------------+----------------------------------+
| 9. Teardown                                       | 1 min 16 s  | yes                              |
+---------------------------------------------------+-------------+----------------------------------+

The measured steps add up to about 12 minutes. With steps 1 and 4 and your narration, plan on **15 to 20 minutes**
(that range is an estimate, not a measurement). The first apply to a working site was 10 min 25 s in trial 2 (1 h 51 min in trial 1).

---

## Before you record (do this off camera)

Do all of it the day before. A failed step on camera costs more than ten minutes of preparation.

+----+-------------------+---------------------------------------------------------------------------------------------+
| #  | Check             | How                                                                                         |
+====+===================+=============================================================================================+
| 1  | Images exist for  | GitHub → Actions: the run for `v0.1.1` is green. `channelops_release.tag` in                |
|    | the tag           | `ansible/group_vars/all/main.yml` is `v0.1.1` with the four digests (a leftover test tag    |
|    |                   | such as `v9.9.9` fails the pull)                                                            |
+----+-------------------+---------------------------------------------------------------------------------------------+
| 2  | AWS login works   | `aws sts get-caller-identity --profile channelops`                                          |
+----+-------------------+---------------------------------------------------------------------------------------------+
| 3  | Nothing left      | `aws ec2 describe-instances --profile channelops --region ap-south-1 --query                |
|    | running           | 'Reservations[].Instances[].[InstanceId,State.Name]' --output text` shows no running        |
|    |                   | instance                                                                                    |
+----+-------------------+---------------------------------------------------------------------------------------------+
| 4  | Your IP matches   | `curl -s https://checkip.amazonaws.com` equals `admin_cidr_blocks` in                       |
|    | the firewall rule | `terraform/terraform.tfvars`. Check again right before recording and **turn off any VPN or  |
|    |                   | tunnel (for example Cloudflare WARP)**: it changes your address and can block SSH and HTTPS |
|    |                   | to the new server                                                                           |
+----+-------------------+---------------------------------------------------------------------------------------------+
| 4b | No tunnel in the  | Run `route -n get 1.1.1.1` and read the `interface:` line: your normal interface (`en0`),   |
|    | way               | not `utun…`. Quit Cloudflare WARP or any VPN and leave it off for the whole recording       |
+----+-------------------+---------------------------------------------------------------------------------------------+
| 4c | Zone is set       | `availability_zone_index = 1` is in `terraform/terraform.tfvars`, so every Terraform        |
|    |                   | command uses the same zone                                                                  |
+----+-------------------+---------------------------------------------------------------------------------------------+
| 4d | Preflightpasses   | `scripts/preflight.sh before` prints `PREFLIGHT PASSED`: your IP matches the firewall rule, |
|    |                   | no tunnel, release tag and digests set                                                      |
+----+-------------------+---------------------------------------------------------------------------------------------+
| 4e | Certificatebudget | Open https://crt.sh/?q=channelops.gatrevo.com and count the certificates issued in the last |
|    |                   | 7 days for one name (count each certificate once: crt.sh lists a certificate and its        |
|    |                   | precertificate as two rows). The limit is 5 per name per week. **Three or fewer:** run with |
|    |                   | HTTPS, with a spare attempt. **Four:** HTTPS has a single attempt and no retry, so prefer   |
|    |                   | the [HTTP-only fallback](#if-the-certificate-limit-is-reached-http-only-run). **Five:** use |
|    |                   | the fallback. Either way the run is not blocked                                             |
+----+-------------------+---------------------------------------------------------------------------------------------+
| 5  | Vault password to | You type it at the Ansible prompt                                                           |
|    | hand              |                                                                                             |
+----+-------------------+---------------------------------------------------------------------------------------------+
| 6  | Supabasebackup    | Dashboard → Database → Backups                                                              |
|    | taken             |                                                                                             |
+----+-------------------+---------------------------------------------------------------------------------------------+
| 7  | Old DNS records   | Namecheap → Advanced DNS: no `app/admin/api.channelops` records, so you show them being     |
|    | deleted           | added. When you add them, set the **TTL to 1 min** (the default 30 min made trial 1 wait 70 |
|    |                   | min)                                                                                        |
+----+-------------------+---------------------------------------------------------------------------------------------+
| 8  | Terraform is      | `cd terraform && terraform init -backend-config=backend.hcl && terraform plan` says         |
|    | initialised       | `13 to add, 0 to change, 0 to destroy`                                                      |
+----+-------------------+---------------------------------------------------------------------------------------------+
| 9  | Screen is clean   | No secrets visible. Do not run `ansible-vault view` or open `vault.yml` on camera. Hide     |
|    |                   | tokens in the terminal history                                                              |
+----+-------------------+---------------------------------------------------------------------------------------------+

**Certificate limit:** Let's Encrypt allows 5 certificates per week for the same set of names, and each full deploy
uses one. Four were used by 2026-11-28 (unchecked). **Before recording, open `crt.sh`, search `channelops.gatrevo.com` and count the
certificates issued in the last 7 days per name; record only when there are 3 or fewer** (the window is rolling, so it
depends on the hour they were issued). Roughly, that is on or after 2026-12-03. A deploy that fails at the certificate
step has no retry left if the limit is hit.

---

## Run of show

### 1. Show what exists (about 1 min)

Show the repo layout and the `deploy/` folder: `terraform/`, `ansible/`, `scripts/`, `docker-compose.yml`.
Show GitHub → Packages: the four images and the `v0.1.1` tag.

check myip = curl -s https://checkip.amazonaws.com

> "The application is already built. This is only about getting it running."

### 2. Create the infrastructure (about 2 min)
 
```bash
cd deploy/terraform
terraform plan
```
Point out: `13 to add, 0 to change, 0 to destroy`. Resources: network, firewall, key pair, server, fixed IP.
SSH is open only to your IP. Web ports 80 and 443 are open to everyone.

```bash
terraform apply  
```
> or terraform apply -var availability_zone_index=2
> or terraform apply -var availability_zone_index=2 -var instance_type=t4g.small
Type `yes`. About 40 seconds. At the end it prints the outputs. Show the DNS table:

```bash
terraform output -raw dns_records
```
> "Terraform does not manage DNS. I copy these values myself."

The billing starts here (about 0.50 USD a day). Mention it.

### 3. Point DNS at the server (about 3 min, mostly waiting)

Namecheap → Domain List → Manage → Advanced DNS. Add three **A records** and set the **TTL to 1 min** (the default is 30 min and one trial waited 70 min):

+------+--------------------+--------------------+
| Type | Host               | Value              |
+======+====================+====================+
| A    | `app.channelops`   | the IP from step 2 |
+------+--------------------+--------------------+
| A    | `admin.channelops` | the IP from step 2 |
+------+--------------------+--------------------+
| A    | `api.channelops`   | the IP from step 2 |
+------+--------------------+--------------------+

Check it has spread (this is the "wait" while you explain the next step):
```bash
dig +short app.channelops.gatrevo.com
dig +short admin.channelops.gatrevo.com
dig +short api.channelops.gatrevo.com
```
Each must print the new IP. The certificate step fails if it does not.

### 4. Connect Ansible to the server (about 1 min)

The IP changes on every rebuild, so update the inventory. Use the **server's** IP from Terraform, not your own
IP from `checkip` (that one is only for the firewall rule):
```bash
cd ../ansible
terraform -chdir=../terraform output -raw ansible_inventory_line
```
Put that line in `inventory/hosts.ini`, then add the key to the end of the line:
```
[channelops]
channelops-app ansible_host=<new ip> ansible_user=ubuntu ansible_ssh_private_key_file=~/.ssh/channelops
```
Run the checks before Ansible: `scripts/preflight.sh after` (from `deploy/`). It confirms that `hosts.ini` has the server's IP, the three
names resolve to it with a short TTL, no tunnel is in the way, SSH answers, and the **SSH host key is already accepted**. If it is not,
run `ssh -i ~/.ssh/channelops ubuntu@<ip> true` once and answer `yes`: an unanswered prompt makes the server drop the connection
after about two minutes and Ansible then reports `UNREACHABLE`. Each failure says what to fix.
Optional check that SSH works: `ssh -i ~/.ssh/channelops ubuntu@<new ip> uname -m` prints `aarch64`.

### 5. Configure and deploy (about 5 min, the main event)

```bash
ansible-playbook site.yml --ask-vault-pass
```
> if ansible fail - ssh -i ~/.ssh/channelops ubuntu@<Instance_IP> true
(You are still in `deploy/ansible` from step 4. For a timed rehearsal, wrap it: `date -u +%T; ansible-playbook site.yml --ask-vault-pass; date -u +%T`.)
Type the vault password (it does not show on screen). While it runs, narrate the roles as they scroll:

+-------------------------------------+--------------------------------------------------------------------------------+
| Stage on screen                     | What to say                                                                    |
+=====================================+================================================================================+
| `common`                            | Base packages, a swap file, automatic security updates                         |
+-------------------------------------+--------------------------------------------------------------------------------+
| `docker`                            | Docker from Docker's own repository, and Compose                               |
+-------------------------------------+--------------------------------------------------------------------------------+
| `nginx`                             | Reverse proxy, then free HTTPS certificates from Let's Encrypt for each name   |
+-------------------------------------+--------------------------------------------------------------------------------+
| `app: Render per-service env files` | Secrets come from the encrypted vault and are never printed                    |
+-------------------------------------+--------------------------------------------------------------------------------+
| `app: Pull the release images`      | The server downloads the published images. It builds nothing                   |
+-------------------------------------+--------------------------------------------------------------------------------+
| `app: Run database migrations`      | Migrations run first. If they fail, nothing is replaced                        |
+-------------------------------------+--------------------------------------------------------------------------------+
| `app: Start / replace containers`   | Then the containers start and wait until healthy                               |
+-------------------------------------+--------------------------------------------------------------------------------+
| `Smoke output`                      | The server tests itself, including a job through the API, Redis and the worker |
+-------------------------------------+--------------------------------------------------------------------------------+

The run ends with `SMOKE PASSED` and a recap like `ok=47 changed=27 failed=0 unreachable=0`.

### 6. Run it a second time (about 2 min): "safe to repeat"

```bash
ansible-playbook site.yml --ask-vault-pass
```
> "A good deployment can be repeated. Same command, nothing to change."

Expect `ok=41 changed=0 failed=0`. The nginx HTTP-phase tasks show `skipping`, and nginx is not reloaded.
(In trial 1 this showed `changed=5`: that was the defect fixed in PR 14.)

### 7. Prove it works from outside (about 1 min)

```bash
cd ..
WEB_URL=https://app.channelops.gatrevo.com ADMIN_URL=https://admin.channelops.gatrevo.com API_URL=https://api.channelops.gatrevo.com scripts/smoke.sh
```
Expect `SMOKE PASSED` in a few seconds. Then open in the browser:
- `https://app.channelops.gatrevo.com` (the padlock shows a Let's Encrypt certificate)
- `https://admin.channelops.gatrevo.com` (redirects to the admin login)
- `https://api.channelops.gatrevo.com/health/ready` (JSON saying database, migrations and Redis are fine)

### 8. Optional: break it and recover it (about 1 min)

Shows recovery, which is part of the evaluation. Use a second terminal on the server:

```bash
ssh -i ~/.ssh/channelops ubuntu@<ip>
cd /opt/channelops
sudo docker compose stop api
```
From your laptop, `curl -s -o /dev/null -w "%{http_code}\n" https://api.channelops.gatrevo.com/health/ready` now prints `502`
(measured: within 4 s). The web and admin sites stay up. Then recover:
```bash
sudo docker compose up -d --wait
```
It is healthy again in about 12 s. **Use `sudo`**: the env files are root-only, so without it you get `permission denied`.

### 9. Tear it down (about 2 min)

> "A demo should not keep billing."

1. Namecheap: delete the three A records.
2. ```bash
   cd terraform
   terraform apply -var="termination_protection=false"
   terraform destroy
   ```
   Type `yes` each time. Termination protection is the safety lock, so the first command lifts it.
3. Confirm nothing is left: the `aws ec2 describe-instances` command from the checklist shows no running instance.

The state bucket, the Supabase database and the GitHub images are untouched, so you can deploy again.

---

## If the certificate limit is reached (HTTP-only run)

Let's Encrypt allows 5 identical certificates a week, so a rebuild can hit the limit. That does not block the demo. The
deployment has an HTTP-only mode that skips the certificate step.

1. In `ansible/group_vars/all/main.yml` set `channelops_tls_enabled: false`. Do this on a **fresh server**: if certificates already
   exist for some names on that server, the flag removes HTTPS for them too.
2. Run `ansible-playbook site.yml --ask-vault-pass` as usual. nginx serves the three names over plain HTTP on port 80, and the
   certificate step is skipped. The flag also switches the app's own settings (`APP_URL`, `WEB_APP_URL`, the auth and
   admin URLs) to `http`, so the containers are recreated with them. Re-running after a failed certificate step is safe.
3. Check it from outside with `http://` addresses:
   ```bash
   WEB_URL=http://app.channelops.gatrevo.com ADMIN_URL=http://admin.channelops.gatrevo.com API_URL=http://api.channelops.gatrevo.com scripts/smoke.sh
   ```
4. **Skip the HTTPS-only checks** in step 7 of the run of show (the padlock, and the `https://` browser and curl checks). Use
   `http://` addresses for the landing page and `http://api.channelops.gatrevo.com/health/ready` instead.
5. Say on camera that this run is HTTP-only because of the weekly certificate limit. The HTTPS evidence is in the earlier
   rehearsals (real certificates, renewal dry run, outside check over HTTPS) in [EVALUATION.md](EVALUATION.md).

What you lose in this mode: no padlock and no certificate step to narrate. The website's sign-in, cookies, cross-origin calls
and the links in emails do not work, because the web and admin images were built with an `https://` API address, so do not
open the sign-in page or use those links on camera. To return to HTTPS, set the flag back to `true` after the limit resets and
run Ansible again.

**This mode is untested on the current roles.** It was last run on a live server in the first design, before the rehearsals, and
the Ansible roles have changed since. If you want certainty, rehearse it once: an HTTP-only run uses **no certificate**, so it
costs only a server hour and does not touch the weekly limit.

---

## If something goes wrong on camera

+------------------------------------------+---------------------------------------------------------------------------+
| What you see                             | What it means and what to do                                              |
+==========================================+===========================================================================+
| Ansible:                                 | Your IP changed or a VPN is on. Check                                     |
| `UNREACHABLE ... Operation timed out`    | `curl -s https://checkip.amazonaws.com` against `terraform.tfvars`. Fix   |
|                                          | with the `-var` command in README (Your IP address), or turn off the VPN. |
|                                          | Then re-run. Nothing changed on the server yet, and Ansible is safe to    |
|                                          | repeat                                                                    |
+------------------------------------------+---------------------------------------------------------------------------+
| Certificate step fails                   | The DNS records are missing or have not spread. Wait for `dig` to show    |
|                                          | the new IP, then re-run Ansible                                           |
+------------------------------------------+---------------------------------------------------------------------------+
| Certificate step fails with              | The weekly Let's Encrypt limit (5 identical certificates) is reached. Do  |
| `too many certificates` or `rate limit`  | not retry. Use the [HTTP-only                                             |
|                                          | fallback](#if-the-certificate-limit-is-reached-http-only-run) and         |
|                                          | continue                                                                  |
+------------------------------------------+---------------------------------------------------------------------------+
| `REMOTE HOST IDENTIFICATION HAS CHANGED` | The IP was reused by a different server. Run `ssh-keygen -R <ip>` and     |
|                                          | retry                                                                     |
+------------------------------------------+---------------------------------------------------------------------------+
| `pull access denied`                     | The GitHub token in the vault is wrong or lacks `read:packages`           |
+------------------------------------------+---------------------------------------------------------------------------+
| `/health/ready` returns 503              | The JSON names which of `database`, `migrations`, `redis` failed          |
+------------------------------------------+---------------------------------------------------------------------------+
| Sign-in goes nowhere in the browser      | The web image was built with the wrong `PUBLIC_API_URL`. Fix the GitHub   |
|                                          | variable, tag a new release, set the tag, deploy again                    |
+------------------------------------------+---------------------------------------------------------------------------+
| `docker compose up -d` on the host says  | The env files are root-only. Run `sudo docker compose ...` from           |
| `permission denied` on `env/api.env`     | `/opt/channelops` (a recovery after stopping a container takes about 12   |
|                                          | s)                                                                        |
+------------------------------------------+---------------------------------------------------------------------------+
| Ansible fails at "Pull the release       | The tag in `group_vars/all/main.yml` does not exist (or the digest is     |
| images" with `not found`                 | wrong). The running release is untouched, and the run puts the host       |
|                                          | `.env` back to the previous release (DEV-060). Fix the tag and run        |
|                                          | Ansible again                                                             |
+------------------------------------------+---------------------------------------------------------------------------+
| `terraform apply` runs for minutes and   | AWS has no capacity for the server type in that zone                      |
| creates no server                        | (`InsufficientInstanceCapacity`, seen in CloudTrail). Stop it, then       |
|                                          | `terraform apply -var availability_zone_index=1` (or `2`)                 |
+------------------------------------------+---------------------------------------------------------------------------+
| SSH or the website times out only from   | A VPN or tunnel (for example Cloudflare WARP) is in the way. Turn it off, |
| your laptop, `route -n get <ip>` shows   | run `curl -s https://checkip.amazonaws.com`, put that address in          |
| `utun0`                                  | `admin_cidr_blocks`, keep the tunnel off for the rest of the run, and     |
|                                          | `terraform apply` with the same `-var availability_zone_index=N` as       |
|                                          | before                                                                    |
+------------------------------------------+---------------------------------------------------------------------------+
| `dig` still shows the old IP for a while | The TTL is too long. Ask the registrar's own nameserver (`dig             |
|                                          | @dns1.registrar-servers.com app.<domain>`): if it has the new IP, it is   |
|                                          | only caching. Set the TTL to 1 minute next time                           |
+------------------------------------------+---------------------------------------------------------------------------+
| `terraform apply` shows a replacement or | **Stop and do not type yes.** Read the plan first                         |
| destroy you did not expect               |                                                                           |
+------------------------------------------+---------------------------------------------------------------------------+

Re-running Ansible is safe to do after a failure: each run continues from where the last one stopped. A run on an unchanged server changes nothing (trial 2: second run `changed=0`, nginx not reloaded, PR 14), so repeating it is safe.

---

## Monitoring and alerts

Only when `channelops_monitoring_enabled` is true. The stack (Prometheus, Alertmanager, Node Exporter, a blackbox prober) runs as its
own Compose project in `/opt/channelops/monitoring`, so it never blocks or removes an app release. Everything is bound to
`127.0.0.1`; reach it with an SSH tunnel:

```bash
ssh -i ~/.ssh/channelops -L 9090:127.0.0.1:9090 -L 9093:127.0.0.1:9093 ubuntu@<ip>
# Prometheus http://localhost:9090   Alertmanager http://localhost:9093
```

Check it on the server: `/opt/channelops/scripts/monitoring-smoke.sh` (prints `MONITORING SMOKE PASSED`).

**Alert email with Gmail** (instead of a Mailtrap sandbox). Proven in the run of 2026-11-28: the test, firing and resolved emails reached the Gmail inbox.

1. Turn on 2-Step Verification for the Google account (App passwords do not appear without it). A work Google Workspace account may have App passwords disabled by an admin: use a personal or throwaway account.
2. Google Account, Security, App passwords: create one named `channelops`. Google shows a 16-character code once. This is **not** your Gmail login password, which must never go into any file here.
3. In `ansible/group_vars/all/main.yml` set `channelops_alert_smtp_host: smtp.gmail.com`, `channelops_alert_smtp_port: 587` (not 465: Alertmanager does not support implicit TLS), `channelops_alert_email_to` (the inbox that receives alerts) and `channelops_alert_email_from` (the same Gmail address, because Gmail rewrites other sender addresses).
4. Put the login in the vault: `ansible-vault edit deploy/ansible/group_vars/all/vault.yml`, then set `vault_alert_smtp_username` (the full Gmail address) and `vault_alert_smtp_password` (the 16-character app password, with or without spaces). Do the same for `vault_grafana_admin_password` (at least 12 characters, only letters, digits and `_ . @ % + = : , -`: the settings check refuses anything else, such as `!` or `#`) and, optionally, `vault_grafana_viewer_password`.
5. Check the spam folder if the test notification does not arrive. Deleting the app password in the Google account stops the emails and nothing else.

**Send a test notification** (arrives by email about 30 seconds later; run on the server):

```bash
curl -s -XPOST http://127.0.0.1:9093/api/v2/alerts -H 'Content-Type: application/json' -d '[{"labels":{"alertname":"TestAlert","severity":"warning"},"annotations":{"summary":"test notification"}}]'
# resolve it: send the same alert with an end time in the past
curl -s -XPOST http://127.0.0.1:9093/api/v2/alerts -H 'Content-Type: application/json' -d "[{\"labels\":{\"alertname\":\"TestAlert\",\"severity\":\"warning\"},\"endsAt\":\"$(date -u -d '-1 min' +%FT%TZ)\"}]"
```

**Grafana.** Published at `https://grafana.<your-domain>` (HTTPS only, behind Grafana's own login: no anonymous access, no sign-up).
When monitoring is on, add a **fourth DNS record** (`grafana.channelops`, same IP, TTL 1 min) next to the other three (a subdomain of the domain you already use, not a new domain; no record is needed for an HTTP-only run, and nothing else in the monitoring stack needs DNS). Sign in as `admin`
with `vault_grafana_admin_password`; if `vault_grafana_viewer_password` is set there is also a read-only account `viewer` for a teammate
(it can see the dashboards and change nothing). Two dashboards are loaded from code and cannot be edited in the browser: *ChannelOps: host
and services* (service health, CPU, memory, disk, response times, alerts firing) and *ChannelOps: logs* (searchable logs by service, errors
per service, nginx 5xx). To change one, edit the JSON in `ansible/roles/monitoring/files/grafana/dashboards/` and run Ansible with `--tags monitoring`.
In an HTTP-only run (certificate limit) Grafana is **not published** (nginx answers 404, so its password never travels unencrypted): use the
tunnel `ssh -L 3003:127.0.0.1:3003 ubuntu@<ip>` and open `http://localhost:3003`.

**Logs.** Alloy collects every container's log (labelled `service`, such as `api`, `web`, `admin`, `worker`, `redis`) and the host's
nginx logs (`service="nginx"`), removes passwords and tokens (also in JSON), bearer credentials, Telegram and Slack tokens, OAuth `code` and session values,
connection-string passwords and email addresses, masks the last number of IPv4 client addresses in nginx lines, adds `env`, and sends
them to Loki (kept for 7 days, with a cap on how fast logs are accepted). **Not removed:** IPv6 addresses, client addresses inside
the containers' own logs, and personal data with no pattern, such as names. Query Loki on the server (or through an SSH tunnel to
port 3100):

```bash
# the last API log lines
curl -s -G http://127.0.0.1:3100/loki/api/v1/query_range --data-urlencode 'query={service="api"}' --data-urlencode 'limit=20' | jq -r '.data.result[].values[][1]'
# errors in any service
curl -s -G http://127.0.0.1:3100/loki/api/v1/query_range --data-urlencode 'query={env="demo"} |~ "(?i)error"' --data-urlencode 'limit=20' | jq -r '.data.result[].values[][1]'
```

### Alert: ServiceDown

*Critical.* The health probe of the API (its readiness check, which also covers the database, migrations and Redis), the web app or the admin app has failed
for 2 minutes.

1. `ssh` in, then `cd /opt/channelops && sudo docker compose ps` to see which container is not healthy.
2. `sudo docker compose logs --tail 100 <service>` (or the Loki queries above) for the cause. For the API, `curl -s http://127.0.0.1:3001/health/ready` names which of `database`, `migrations` or `redis` failed.
3. Recover: `sudo docker compose up -d --wait` (use `sudo`: the env files are root-only).
4. Verify with `scripts/smoke.sh`. The alert resolves by itself once the probe succeeds.

### Alert: LowDiskSpace

*Warning.* Less than 15% of the server disk has been free for 5 minutes.

1. `df -h /` and `sudo docker system df` to see what is using it.
2. Container logs are already rotated (10 MB, a few files each) and Prometheus keeps at most 1 GB. Remove unused images: `sudo docker image prune -a` (this keeps the images in use). Each deploy now does this before it pulls.
3. If it is still tight, raise `root_volume_size_gb` in Terraform on the next rebuild.

### Alert: HighMemoryUse

*Warning.* Less than 10% of the memory has been available for 10 minutes.

1. `free -m` and `sudo docker stats --no-stream` to see which container is large.
2. To free memory quickly, stop monitoring: `cd /opt/channelops/monitoring && sudo docker compose stop`. The apps are not affected.
3. If it keeps happening, use a larger instance type (`instance_type = "t4g.medium"`).

### Alert: MonitoringTargetDown

*Warning.* Prometheus cannot scrape one of the monitoring components for 2 minutes.

1. `cd /opt/channelops/monitoring && sudo docker compose ps`, then `sudo docker compose logs --tail 100 <service>`.
2. Restart: `sudo docker compose up -d`. If a settings file is wrong, run Ansible again (`--tags monitoring`): it validates the settings before starting anything.

---

## Payments: Flutterwave (one-time, owner)

1. In the Flutterwave dashboard (test mode first), Settings → API keys: copy the secret key into `FLUTTER_WAVE_SECRET_KEY`.
2. Settings → Webhooks: set the URL to `https://<api host>/webhooks/billing/flutterwave`, type a long random "secret hash",
   put the same value in `FLUTTER_WAVE_WEBHOOK_HASH`, and switch retries on. Without the hash every webhook is refused.
3. Set `FLUTTER_WAVE_MERCHANT_COUNTRY` to the country of the business account.
4. Restart the api. The admin app's Payment providers page now lists Flutterwave; choose it as the active provider.
5. Charging a saved card with no customer action (needed for automatic renewals) has to be switched on by Flutterwave
   support for the account. Until it is, a renewal is reported as failed ("The card needs the customer to confirm the
   payment") and the customer pays by starting a new payment.

## Slack events (one-time, owner)

Slack can tell the API at once when the app is uninstalled, a token is revoked, or a channel is archived or deleted. This needs a change in the Slack app settings that only the app owner can make:

1. Open the Slack app at api.slack.com/apps, then **Event Subscriptions**.
2. The request URL is `<APP_URL>/api/connectors/slack/events` (it is already verified if channel monitoring works).
3. Under **Subscribe to bot events** add `message.channels` and `message.groups` (reply tracking), `channel_archive`, `group_archive`, `channel_deleted`, `group_deleted`, `app_uninstalled` and `tokens_revoked` (the last two sit under workspace events; Slack lists `group_archive` for older apps only, so it may not be offered). Save.
4. Check: archive a test channel that is connected; within a few seconds the channel shows as disconnected in ChannelOps.

The bot scopes the app needs are in the manifest under "Connect Slack and Telegram on a deployed server" below; keep that list as the one copy. A workspace connected before `files:write` and `channels:join` were added must reconnect once to grant them.

The app also needs the `channels:read` and `groups:read` scopes for the per-channel health check. Without them the check falls back to the token check and an archived channel is found only when a send fails.

---

## Connect Slack and Telegram on a deployed server (one-time, owner)

Slack and Telegram can only send replies back to a server they can reach, so test them on the deployed address, not on a laptop. In
this section `<api domain>` is `channelops_domains.api` from `ansible/group_vars/all/main.yml`, for example `api.example.com`.

Run the commands from `deploy/ansible`. Secrets go in the vault (`ansible-vault edit group_vars/all/vault.yml`), never in chat, a
file or an image. After a change, run `ansible-playbook site.yml --ask-vault-pass --tags app` so the containers restart with the
new values.

+---------------------------+----------------+-----------------------------+-------------------------------------------+
| Variable                  | Used by        | Vault block                 | Needed for                                |
+===========================+================+=============================+===========================================+
| `SLACK_CLIENT_ID`,        | api            | `vault_api_extra_env`       | Slack                                     |
| `SLACK_CLIENT_SECRET`     |                |                             |                                           |
+---------------------------+----------------+-----------------------------+-------------------------------------------+
| `SLACK_SIGNING_SECRET`    | api            | `vault_api_extra_env`       | Slack (the events address answers 503     |
|                           |                |                             | without it)                               |
+---------------------------+----------------+-----------------------------+-------------------------------------------+
| `TELEGRAM_BOT_TOKEN`      | api and worker | `vault_api_extra_env` and   | the shared Telegram bot only              |
|                           |                | `vault_worker_extra_env`    |                                           |
+---------------------------+----------------+-----------------------------+-------------------------------------------+
| `TELEGRAM_WEBHOOK_SECRET` | api            | `vault_api_extra_env`       | the shared Telegram bot only (the webhook |
|                           |                |                             | answers 503 without it)                   |
+---------------------------+----------------+-----------------------------+-------------------------------------------+

A customer's own Telegram bot needs none of the Telegram variables: its token is stored for that customer when they connect it.

### Slack

1. Open api.slack.com/apps, choose **Create New App**, then **From a manifest**, pick your test workspace and paste this. Replace
   `<api domain>`. It has no event subscriptions on purpose: Slack checks that address when it is saved, and the server refuses
   it until it knows the signing secret, which only exists once the app is created.

   ```json
   {
     "display_information": { "name": "ChannelOps Test", "description": "Test app for ChannelOps announcements" },
     "features": { "bot_user": { "display_name": "ChannelOps Test", "always_online": false } },
     "oauth_config": {
       "redirect_urls": ["https://<api domain>/api/connectors/slack/callback"],
       "scopes": {
         "bot": [
           "channels:read", "groups:read", "channels:join", "chat:write", "chat:write.public", "chat:write.customize",
           "users:read", "files:write", "channels:history", "groups:history", "reactions:read"
         ]
       }
     },
     "settings": {
       "org_deploy_enabled": false,
       "socket_mode_enabled": false,
       "token_rotation_enabled": false
     }
   }
   ```

2. Under **Basic Information**, **App Credentials**, copy the Client ID, Client Secret and Signing Secret into `vault_api_extra_env`
   as `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` and `SLACK_SIGNING_SECRET`. Run the Ansible command above.
3. Under **Event Subscriptions** turn events on, set the request address to `https://<api domain>/api/connectors/slack/events`
   (it shows **Verified**) and add the bot events listed in "Slack events" below.
4. The redirect address must equal the server's `APP_URL` plus `/api/connectors/slack/callback`. Addresses and scopes can be edited
   later under **OAuth & Permissions**; after a scope change every workspace must reconnect.

### Telegram

1. In Telegram open `@BotFather` (the one with the blue tick) and send `/newbot`. Give it a name and a username that ends in `bot`.
   BotFather replies with the token. Treat it like a password; `/revoke` gives a new one if it leaks.
2. Send `/setprivacy`, choose the bot, then **Disable**, so the bot sees group messages and replies can be tracked. Telegram applies
   this only to groups the bot joins afterwards: remove and re-add the bot in groups it joined before.
3. Shared bot only: put the token in both vault blocks as `TELEGRAM_BOT_TOKEN` and make the webhook secret with
   `openssl rand -hex 32`, stored as `TELEGRAM_WEBHOOK_SECRET`. Run the Ansible command. The API registers the webhook with Telegram
   by itself each time it starts, so a changed secret, token or domain needs only a restart. Telegram keeps one webhook per bot:
   use a separate bot for staging or any other environment, never the production token. The API log says
   `[telegram] shared bot webhook registered`, and `GET /api/connectors/telegram/bot-info` (signed in) shows the bot's username when
   the token works.
4. Own bot: in ChannelOps open **Settings**, **Integrations**, **Telegram** and paste the bot token. No server variable is needed;
   the webhook is registered for you at `https://<api domain>/webhooks/telegram/<connection id>`.

### Discord

1. Open `discord.com/developers/applications`, choose **New Application** and name it. On **General Information** copy the
   Application ID and, under **OAuth2**, the Client Secret.
2. Under **OAuth2**, **Redirects**, add `https://<api domain>/api/connectors/discord/callback`. It must equal the server's
   `APP_URL` plus that path.
3. Under **Bot**, choose **Reset Token** and copy it. Turn on **Message Content Intent** (needed to see replies). Keep
   **Public Bot** on so customers can add it to their servers.
4. Store the three values in `vault_api_extra_env` as `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` and `DISCORD_BOT_TOKEN`. Run
   the Ansible command above. One bot token serves every connected server; a server connected before this variable existed must
   be connected again.
5. **Sync channels** lists every text, announcement, voice, stage, forum and media channel of the server; the owner ticks
   the ones to connect and the rest are remembered as left out. Posting in forum and media channels creates a post, which
   needs the bot's Create Public Threads and Send Messages in Threads permissions. A server connected before these were
   asked for must be connected again (**Reconnect**) to grant them.

6. A customer can also connect their own bot (**Use your own bot** on the Discord card): they create an application, paste its
   bot token, and choose a server. Messages then come from their bot, and the shared bot settings above are not used for that
   server. Their token is kept encrypted like the shared one. They turn on **Message Content Intent** in their portal for
   replies to be read.
7. **Live replies (optional).** Replies and confirmation reactions are read by polling every 30 seconds. To get them within
   seconds, set `channelops_discord_gateway: true` in `group_vars/all/main.yml` and run the Ansible command above. The
   `discord-gateway` container (the worker image, 256 MB) then keeps one live Discord connection for the shared bot and one
   for each customer's own bot. The worker polls a connection only every 5 minutes while its live connection is up, and every
   30 seconds when it is not. **Message Content Intent** must be on for each bot. If it is off, or the live connection has
   been down for 10 minutes, the Discord card says so under that server. Once the shared bot is in 100 servers, Discord
   requires you to verify the app and be approved for Message Content before it can join more; a customer's own bot is
   counted on its own. A deploy restarts the container and drops the connection for a few seconds. Check it with
   `docker compose logs discord-gateway`: each bot logs `live` once connected. The container is limited to 256 MB; if
   `docker stats` shows it near that or it is killed for memory, raise `mem_limit` for `discord-gateway` in
   `docker-compose.cloud.yml`. It is idle, using almost nothing, while the setting is false. A rollback to a release from
   before this one has no live-connection file in the image: set `channelops_discord_gateway: false` and remove the
   `discord-gateway` service from the compose files before rolling back, or it restarts in a loop.
8. **Confirm button.** While the live connection is on, a Discord announcement that asks for confirmation also carries a
   **Confirm** button, and the page shows who pressed it. Webhook connections and announcements sent before this release keep
   the ✅ reaction and the link only. A customer's own bot must leave **Interactions Endpoint URL** empty in the Discord
   developer portal: while one is set, Discord sends button presses there and nothing reaches ChannelOps, so a person sees
   "interaction failed". No new permission or setting is needed.

### WhatsApp: linked phone (optional, unofficial, owner)

Read this before turning it on. Linking a phone as a companion device is **not** an official WhatsApp route. WhatsApp's terms
forbid unofficial clients and bulk automation, and it can ban a linked number, so use it only for numbers a customer is
willing to lose. The official route (Meta Cloud API, **Settings**, **Integrations**, **WhatsApp**) is unchanged. ADR 0043
records the decision.

1. Set `channelops_whatsapp_linked: true` in `group_vars/all/main.yml` and run the Ansible command. The `whatsapp-linked`
   container (the worker image, 512 MB) then keeps each linked phone connected and sends its queued messages. The worker also
   reads the setting, so the dispatcher holds a linked send while it is off. Exactly one copy must run: a number must have one
   connection, and the container takes a lease per number as a second guard.
2. In the admin app (super admin), open **WhatsApp phone limits**: switch the method on for one organisation, under **One
   organisation**, or for everyone with **Switch for everyone**, and set the limits (the defaults are starting values, not
   advice from WhatsApp). Each change needs a reason and is written to the audit log. **WhatsApp linked phones** lists every
   linked number with its state, today's sends and whether its breaker has stopped it; any staff member can pause or resume a
   number there, and a super admin can set a proxy (an `http://` or `https://` address, used when the number next connects, so
   pause and resume it to apply at once) or unlink it. While the setting is false the container is idle and every linked send is
   held, then given up after 7 days.
3. Outside production the container only sends to groups listed in `ALLOWED_TEST_JIDS` (comma-separated group ids ending
   `@g.us`). Production ignores it.
4. The sessions are encrypted in the database with a key derived from `BETTER_AUTH_SECRET`: changing that secret makes every
   linked phone need linking again.
5. Logs: `docker compose logs whatsapp-linked`. A phone logged out from WhatsApp's **Linked devices** screen shows as
   "needs linking again" and its messages wait; linking again releases them. The process alone, with no phone, uses about
   55 MB after loading the library; memory per linked phone is not yet measured, so watch `docker stats` and raise `mem_limit`
   for `whatsapp-linked` in `docker-compose.cloud.yml` as numbers are added.
6. A rollback to a release from before this one has no `whatsapp-linked` entry point: set `channelops_whatsapp_linked: false`
   and remove the `whatsapp-linked` service from the compose files before rolling back, or it restarts in a loop.

**Trying it safely (spare number):** use a spare SIM and a WhatsApp account you can lose. Create a group with only you and a
second phone, note its group id, set `ALLOWED_TEST_JIDS` to it and `WHATSAPP_LINKED_ENABLED=true` for the local worker, start
`node dist/whatsapp-linked.js`, link the phone from the screen, and send a test announcement to that group.

### Check it works

- Slack: connect the workspace from **Settings**, **Integrations**; choose a channel; send a test announcement; reply in the
  channel and see the reply in ChannelOps.
- Telegram: add the bot to a test group, send a test announcement, reply in the group and see the reply in ChannelOps.
- Discord: connect a test server from **Settings**, **Integrations**, **Discord**, import its channels, send a test announcement and add a reaction to confirm it. With live replies on, a reply or reaction shows within seconds.
- A workspace connected before `files:write` and `channels:join` were added must reconnect once. The Integrations page shows "Attachments and joining public channels need extra permissions" with a **Re-authorize** link for such a workspace.

---

## First admin sign-in (one-time, owner)

A new install has no staff accounts, so the admin panel (`https://<admin domain>`) has a first-run password, `SUPER_ADMIN_PASSWORD`
(vault name `vault_super_admin_password`). Its one job is to create your own named super-admin account. Once an admin
has set a password the admin app normally refuses it (403, "An admin account is already set up"). A pending invite does not
count, so the password keeps working until you finish step 4, including if the invite email is lost or the invite expires. The
refusal also needs the admin app to reach the API: if the API is down or `API_URL` is wrong the check is skipped and the password
works again. With the variable unset or
empty the sign-in returns 503. The vault value may be empty: the deploy does not require it.

Before you start: staff invites and the sign-in code are sent by email, so the email provider must work (`EMAIL_PROVIDER`,
and `vault_resend_api_key` for Resend). Send yourself any other email first to be sure. Both apps must share `ADMIN_JWT_SECRET` (the vault gives them the same value).

1. Make the password: `openssl rand -base64 24`. Use a different one for each environment. Store it in the vault as
   `vault_super_admin_password`, then run the Ansible command (`ansible-playbook site.yml --ask-vault-pass --tags app`) from
   `deploy/ansible`.
2. Open the admin panel, leave the email empty and sign in with that password. A yellow "Bootstrap mode" banner shows; it
   names the variable, never the value.
3. Open **Admin team**, invite yourself with the role **Super Admin**. You receive an email with a link to set your password.
4. Sign out. Sign in with your email and password, then enter the 6-digit code that is emailed to you.
5. Remove `vault_super_admin_password` from the vault (set it empty) and run the Ansible command again. The banner goes away.

Why step 5 still matters: a first-run sign-in lasts 1 hour, and stops working as soon as any admin has a password. The
password itself stays valid for a new first-run sign-in only while no admin has a password, so do not leave it set.

If the invite email is lost, fix the email provider, sign in with the first-run password again and use **Resend invite** next to
your name in **Admin team**. The same rule means an invite that nobody accepts leaves the password working, so remove it from the
vault as soon as your own account works.

---

## After recording

- Destroy the server (step 9) and delete the DNS records.
- When the whole course is finished, follow "Final clean-up" in [README.md](README.md#final-clean-up-when-the-course-is-finished): delete the state bucket and the IAM access key.
- Keep `vault.yml`, `terraform.tfvars` and `backend.hcl` out of any screen share.
