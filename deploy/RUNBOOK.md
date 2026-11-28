# Demo runbook: deploying ChannelOps from scratch

The video shows the deployment process, not the website. Everything below is in the order you
do it on camera. Commands are copy-paste. Timings marked ~ are estimates; time one rehearsal.

Step-by-step detail lives in [README.md](README.md). This file is the script.

---

## The story in one minute (say this first)

1. **GitHub Actions** builds four container images and publishes them to GHCR. Nothing is built on the server.
2. **Terraform** creates the infrastructure on AWS: network, firewall, one Arm server, one fixed IP.
3. **Namecheap**: you point three names at that IP.
4. **Ansible** configures the server: Docker, nginx, HTTPS certificates, secrets, database migrations, start the app.
5. **Smoke checks** prove it works. Then destroy it so it stops costing money.

Why two tools: Terraform builds the machine. Ansible sets up what runs on it.

---

## Before you record (do this off camera)

Do all of it the day before. A failed step on camera costs more than ten minutes of preparation.

| # | Check | How |
| - | ----- | --- |
| 1 | Images exist for the tag | GitHub → Actions: the run for `v0.1.0` is green. `channelops_release.tag` in `ansible/group_vars/all/main.yml` is `v0.1.0` |
| 2 | AWS login works | `aws sts get-caller-identity --profile channelops` |
| 3 | Nothing left running | `aws ec2 describe-instances --profile channelops --region ap-south-1 --query 'Reservations[].Instances[].[InstanceId,State.Name]' --output text` shows no running instance |
| 4 | Your IP matches the firewall rule | `curl -s https://checkip.amazonaws.com` equals `admin_cidr_blocks` in `terraform/terraform.tfvars`. Check again right before recording and **turn off any VPN or tunnel (for example Cloudflare WARP)**: it changes your address and can block SSH and HTTPS to the new server |
| 5 | Vault password to hand | You type it at the Ansible prompt |
| 6 | Supabase backup taken | Dashboard → Database → Backups |
| 7 | Old DNS records deleted | Namecheap → Advanced DNS: no `app/admin/api.channelops` records, so you show them being added |
| 8 | Terraform is initialised | `cd terraform && terraform init -backend-config=backend.hcl && terraform plan` says `13 to add, 0 to change, 0 to destroy` |
| 9 | Screen is clean | No secrets visible. Do not run `ansible-vault view` or open `vault.yml` on camera. Hide tokens in the terminal history |

**Certificate limit:** Let's Encrypt allows 5 certificates per week for the same set of names.
Each full deploy uses one. Count your rehearsals, and do not do more than 3 or 4 in a week.

---

## Run of show

### 1. Show what exists (about 1 min)

Show the repo layout and the `deploy/` folder: `terraform/`, `ansible/`, `scripts/`, `docker-compose.yml`.
Show GitHub → Packages: the four images and the `v0.1.0` tag.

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
Type `yes`. About 30 seconds. At the end it prints the outputs. Show the DNS table:

```bash
terraform output -raw dns_records
```
> "Terraform does not manage DNS. I copy these values myself."

The billing starts here (about 0.50 USD a day). Mention it.

### 3. Point DNS at the server (about 2 min, plus waiting)

Namecheap → Domain List → Manage → Advanced DNS. Add three **A records** and set the **TTL to 1 min** (the default is 30 min and one trial waited 70 min):

| Type | Host               | Value                |
| ---- | ------------------ | -------------------- |
| A    | `app.channelops`   | the IP from step 2   |
| A    | `admin.channelops` | the IP from step 2   |
| A    | `api.channelops`   | the IP from step 2   |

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
Optional check that SSH works: `ssh -i ~/.ssh/channelops ubuntu@<new ip> uname -m` prints `aarch64`.

### 5. Configure and deploy (about 5 to 10 min, the main event)

```bash
ansible-playbook site.yml --ask-vault-pass
```
Type the vault password (it does not show on screen). While it runs, narrate the roles as they scroll:

| Stage on screen | What to say |
| --------------- | ----------- |
| `common` | Base packages, a swap file, automatic security updates |
| `docker` | Docker from Docker's own repository, and Compose |
| `nginx` | Reverse proxy, then free HTTPS certificates from Let's Encrypt for each name |
| `app: Render per-service env files` | Secrets come from the encrypted vault and are never printed |
| `app: Pull the release images` | The server downloads the published images. It builds nothing |
| `app: Run database migrations` | Migrations run first. If they fail, nothing is replaced |
| `app: Start containers` | Then the containers start and wait until healthy |
| `Smoke output` | The server tests itself |

The run ends with `SMOKE PASSED` and a recap showing `failed=0 unreachable=0`.

### 6. Prove it works from outside (about 2 min)

```bash
cd ..
WEB_URL=https://app.channelops.gatrevo.com ADMIN_URL=https://admin.channelops.gatrevo.com API_URL=https://api.channelops.gatrevo.com scripts/smoke.sh
```
Expect `SMOKE PASSED`. Then open in the browser:
- `https://app.channelops.gatrevo.com` (the padlock shows a Let's Encrypt certificate)
- `https://admin.channelops.gatrevo.com` (redirects to the admin login)
- `https://api.channelops.gatrevo.com/health/ready` (JSON saying database, migrations and Redis are fine)

### 7. Tear it down (about 3 min)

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

## If something goes wrong on camera

| What you see | What it means and what to do |
| ------------ | ---------------------------- |
| Ansible: `UNREACHABLE ... Operation timed out` | Your IP changed or a VPN is on. Check `curl -s https://checkip.amazonaws.com` against `terraform.tfvars`. Fix with the `-var` command in README (Your IP address), or turn off the VPN. Then re-run. Nothing changed on the server yet, and Ansible is safe to repeat |
| Certificate step fails | The DNS records are missing or have not spread. Wait for `dig` to show the new IP, then re-run Ansible |
| `REMOTE HOST IDENTIFICATION HAS CHANGED` | The IP was reused by a different server. Run `ssh-keygen -R <ip>` and retry |
| `pull access denied` | The GitHub token in the vault is wrong or lacks `read:packages` |
| `/health/ready` returns 503 | The JSON names which of `database`, `migrations`, `redis` failed |
| Sign-in goes nowhere in the browser | The web image was built with the wrong `PUBLIC_API_URL`. Fix the GitHub variable, tag a new release, set the tag, deploy again |
| `docker compose up -d` on the host says `permission denied` on `env/api.env` | The env files are root-only. Run `sudo docker compose ...` from `/opt/channelops` (a recovery after stopping a container takes about 12 s) |
| Ansible fails at "Pull the release images" with `not found` | The tag in `group_vars/all/main.yml` does not exist (or the digest is wrong). The running release is untouched, but the host `.env` now names the bad tag (DEV-060). Fix the tag and run Ansible again, or copy `/opt/channelops/.env.previous` back to `.env` |
| `terraform apply` runs for minutes and creates no server | AWS has no capacity for the server type in that zone (`InsufficientInstanceCapacity`, seen in CloudTrail). Stop it, then `terraform apply -var availability_zone_index=1` (or `2`) |
| SSH or the website times out only from your laptop, `route -n get <ip>` shows `utun0` | A VPN or tunnel (for example Cloudflare WARP) is in the way. Turn it off, run `curl -s https://checkip.amazonaws.com`, put that address in `admin_cidr_blocks`, keep the tunnel off for the rest of the run, and `terraform apply` with the same `-var availability_zone_index=N` as before |
| `dig` still shows the old IP for a while | The TTL is too long. Ask the registrar's own nameserver (`dig @dns1.registrar-servers.com app.<domain>`): if it has the new IP, it is only caching. Set the TTL to 1 minute next time |
| `terraform apply` shows a replacement or destroy you did not expect | **Stop and do not type yes.** Read the plan first |

Re-running Ansible is safe to do after a failure: each run continues from where the last one stopped. It is not yet fully idempotent (DEV-020): each run rewrites the nginx config and reloads nginx, so the site can briefly lose HTTPS. Do not re-run it while someone is using the site.

---

## After recording

- Destroy the server (step 7) and delete the DNS records.
- When the whole course is finished, follow "Final clean-up" in [README.md](README.md#final-clean-up-when-the-course-is-finished): delete the state bucket and the IAM access key.
- Keep `vault.yml`, `terraform.tfvars` and `backend.hcl` out of any screen share.
