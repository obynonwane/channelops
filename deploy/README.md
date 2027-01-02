# ChannelOps deployment

Runs ChannelOps from images published to GitHub Container Registry (GHCR). Nothing is built here.

- **On your machine:** `docker-compose.yml`
- **On AWS:** one small server, created with **Terraform** and set up with **Ansible**, served over HTTPS by nginx

The database is Supabase (external). Redis runs as a container.
Costs, secrets, migrations and other details are in **[REFERENCE.md](REFERENCE.md)**.

**Contents:** [Run locally](#1-run-locally) · [Deploy to AWS](#2-deploy-to-aws) · [Redeploy](#3-redeploy-second-time-onwards) · [After deployment](#4-after-deployment) · [Tear down](#5-tear-down) · [Final clean-up](#final-clean-up-when-the-course-is-finished) · [Troubleshooting](#troubleshooting)

---

## What is in this folder

```
docker-compose.yml         the stack: redis, redis-ui, api, worker, web, admin
docker-compose.cloud.yml   extra settings for the server (pinned images, migrate first, health checks)
backend.env, frontend.env  your LOCAL settings (git-ignored)
scripts/smoke.sh           checks that everything works
terraform/                 creates the AWS server, network and firewall
ansible/                   installs Docker and nginx, writes secrets, starts the release
REFERENCE.md               cost, secrets, migrations, Redis, rollback
ses/                       Amazon SES setup: topics, bucket, receipt rule, permissions, production access
terraform-ses/             creates the SES topics, received-mail bucket and receipt rule (its own state)
RUNBOOK.md                 the script for the demo video
EVALUATION.md              trial timings, pipeline data and the failure log
DECISIONS.md               pointer to docs/adr/, where the decisions now live (one ADR each)
```

+---------+------+------------------+
| Service | Port | On the server    |
+=========+======+==================+
| web     | 3000 | `app.<domain>`   |
+---------+------+------------------+
| api     | 3001 | `api.<domain>`   |
+---------+------+------------------+
| admin   | 3002 | `admin.<domain>` |
+---------+------+------------------+
| worker  | none | internal only    |
+---------+------+------------------+

---

## 1. Run locally

```bash
cp backend.env.example backend.env       # fill in DATABASE_URL and secrets
cp frontend.env.example frontend.env
docker login ghcr.io -u <github-username>   # token with read:packages
export GHCR_TAG=v0.1.3                      # a release tag; images exist only for tags
docker compose pull
docker compose up -d
scripts/smoke.sh                            # should end with SMOKE PASSED
```

Open web http://localhost:3000, API http://localhost:3001, admin http://localhost:3002,
Redis UI http://localhost:5540 (add a database with host `redis`, port `6379`).

On Apple Silicon with images built before multi-arch support, run
`export DOCKER_DEFAULT_PLATFORM=linux/amd64` first.

---

## 2. Deploy to AWS

The seven steps, in order:

1. [Tools and AWS access](#step-1-tools-and-aws-access)
2. [Secrets](#step-2-secrets)
3. [Publish the images](#step-3-publish-the-images)
4. [Create the server (Terraform)](#step-4-create-the-server-terraform)
5. [Point DNS at the server](#step-5-point-dns-at-the-server)
6. [Set up the server (Ansible)](#step-6-set-up-the-server-ansible)
7. [Check it works](#step-7-check-it-works)

### Step 1: Tools and AWS access

```bash
brew install terraform ansible awscli
aws configure --profile channelops          # access key, secret, region ap-south-1, output json
aws sts get-caller-identity --profile channelops    # should print your account
ssh-keygen -t ed25519 -f ~/.ssh/channelops          # one SSH key for the server
```

Use an IAM user with `AdministratorAccess` for a demo, not your root account.
Delete its access key when you are finished.

### Step 2: Secrets

All secrets live in one file, `ansible/group_vars/all/vault.yml`. Encrypt it:

```bash
cd ansible
ansible-vault encrypt group_vars/all/vault.yml     # asks you to invent a password
```

- **Keep the vault password somewhere safe.** Without it the file cannot be read.
- Read it: `ansible-vault view group_vars/all/vault.yml`
- Change a value: `ansible-vault edit group_vars/all/vault.yml`

**GitHub token** (`vault_ghcr_token`): the server uses it to download your private images.
GitHub → Settings → Developer settings → Personal access tokens → **Tokens (classic)** →
tick only **`read:packages`**. Put it in the vault before you encrypt, or with `ansible-vault edit`.

### Step 3: Publish the images

The web and admin images have two addresses baked in when they are built, so set them first.

1. GitHub repo → Settings → Secrets and variables → Actions → **Variables**:
   - `PUBLIC_API_URL` = `https://api.<your-domain>`
   - `PUBLIC_BASE_DOMAIN` = `<your-domain>`
2. Tag a release. **This publishes the images.**
   ```bash
   git tag vX.Y.Z && git push origin vX.Y.Z   # a new number each time; the rehearsals used v0.1.1
   ```
3. Wait for the GitHub Actions run to finish (four images, two CPU types each).
4. In `ansible/group_vars/all/main.yml` set `channelops_release.tag` to that tag (the rehearsals used `v0.1.1`) and add its four digests.

### Step 4: Create the server (Terraform)

#### Terraform state bucket (once)

Terraform keeps its record of what it built in a private S3 bucket. Create it by hand.
Pick a name nobody else has (lowercase letters, numbers, hyphens), for example `channelops-tfstate-48213`.

```bash
export AWS_PROFILE=channelops
B=<your-bucket-name>
aws s3api create-bucket --bucket $B --region ap-south-1 --create-bucket-configuration LocationConstraint=ap-south-1
aws s3api put-bucket-versioning --bucket $B --versioning-configuration Status=Enabled
aws s3api put-public-access-block --bucket $B --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-encryption --bucket $B --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
```

#### Your IP address (for SSH) 

Only your own address may reach SSH (port 22). Web ports 80 and 443 stay open to everyone.

1. Get your IP: `curl -s https://checkip.amazonaws.com`  (for example `102.89.34.17`)
2. Put it in `terraform/terraform.tfvars` with `/32` after it:
   ```hcl
   admin_cidr_blocks = ["102.89.34.17/32"]
   ```
3. **If your IP changes** (new network, router restart), SSH stops working. From the new network run:
   ```bash
   cd terraform
   terraform apply -var="admin_cidr_blocks=[\"$(curl -s https://checkip.amazonaws.com)/32\"]"
   ```
4. Before every Ansible run, check that `curl -s https://checkip.amazonaws.com` matches `terraform.tfvars`.

#### Create it

```bash
cd terraform
cp terraform.tfvars.example terraform.tfvars    # then fill in: ssh_public_key, admin_cidr_blocks, aws_profile
cp backend.hcl.example backend.hcl              # then put your bucket name in it
terraform init -backend-config=backend.hcl
terraform plan          # read it: about 13 resources, nothing changes or is destroyed
terraform apply         # this creates the server and starts the billing
terraform output public_ip
terraform output -raw dns_records     # the DNS table to copy into Namecheap (Step 5)
```

Run `terraform plan` again any time. It should say "No changes". Terraform does not manage DNS or detect your IP.

`ssh_public_key` is the **text** of `~/.ssh/channelops.pub`.

### Step 5: Point DNS at the server

At your DNS provider (Namecheap: Advanced DNS) add **A records** pointing at `public_ip`.
Print the exact values to copy with `terraform output -raw dns_records` (set `dns_domain` and `dns_zone` in `terraform.tfvars` if you use another domain).
For the demo domain `channelops.gatrevo.com`, the Host values are:

+------+--------------------+---------------------------------+
| Type | Host               | Value                           |
+======+====================+=================================+
| A    | `app.channelops`   | the server IP                   |
+------+--------------------+---------------------------------+
| A    | `admin.channelops` | the server IP                   |
+------+--------------------+---------------------------------+
| A    | `api.channelops`   | the server IP                   |
+------+--------------------+---------------------------------+
| A    | `redis.channelops` | only if you enable the Redis UI |
+------+--------------------+---------------------------------+

Wait until `dig +short app.channelops.gatrevo.com` shows the IP. Certificates need this.

**Email replies (optional).** Replies to announcement emails arrive on a subdomain that points at your email provider,
not at this server. Pick one (for example `replies.channelops.gatrevo.com`), set it as `INBOUND_EMAIL_DOMAIN` on the api
and the worker, add the receiving MX record the provider shows for it, and point the provider's webhook at
`https://api.<your domain>/webhooks/email/<provider>`. Without `INBOUND_EMAIL_DOMAIN` replies stay off. With Ansible, put `INBOUND_EMAIL_DOMAIN` in `channelops_api_env` and `channelops_worker_env`, and `CLAMAV_HOST` in `channelops_api_env`, because the role passes on only the variables it lists. A customer who has
verified a sending domain can use their own `replies.<their domain>` instead (Settings, Email replies). Files in a reply
are kept only when `CLAMAV_HOST` points at a running ClamAV daemon and file storage is set up.

### Step 6: Set up the server (Ansible)

```bash
cd ansible
ansible-galaxy collection install -r requirements.yml
cp inventory/hosts.ini.example inventory/hosts.ini     # paste the line from: terraform output ansible_inventory_line
```

In `hosts.ini` add the key to that line: `ansible_ssh_private_key_file=~/.ssh/channelops`.
This copy is for the first time only. On a redeploy `hosts.ini` already exists, so edit the IP in it (see [Redeploy](#3-redeploy-second-time-onwards)).
Make sure `group_vars/all/main.yml` has your hostnames, `channelops_letsencrypt_email` and the release tag.

**Before the first run, take a Supabase backup.** The first deploy applies three database migrations to your existing database.

```bash
ansible-playbook site.yml --check --diff --ask-vault-pass    # optional dry run
ansible-playbook site.yml --ask-vault-pass                   # the real run
```

It installs Docker and nginx, gets the HTTPS certificates, runs the database migrations,
starts the containers and runs the smoke checks.
No DNS yet? Set `channelops_tls_enabled: false` for a first HTTP-only run, then set it back and run with `--tags nginx`.

### Step 7: Check it works

```bash
WEB_URL=https://app.<domain> ADMIN_URL=https://admin.<domain> API_URL=https://api.<domain> scripts/smoke.sh
```

You want `SMOKE PASSED`. Then open `https://app.<domain>` in a browser.

To use the admin panel, follow [First admin sign-in](RUNBOOK.md#first-admin-sign-in-one-time-owner) once: it creates your own named super admin and removes the first-run password.

---

## 3. Redeploy (second time onwards)

For when you destroyed the server and want it back. The images are already published and the
one-time setup (tools, vault, state bucket, `terraform.tfvars`, `backend.hcl`, SSH key) is done.
The IP address is new every time, so DNS and `hosts.ini` must be updated.

1. **Run `scripts/preflight.sh before`** (from this folder). It checks the items below and tells you what to fix.
   **Check your IP** matches `admin_cidr_blocks` in `terraform/terraform.tfvars`, and turn off any VPN:
   `curl -s https://checkip.amazonaws.com`. If it differs, edit the file. A VPN or security tunnel (for example
   Cloudflare WARP) changes both the address you appear from and the route to the server, so keep it off for the
   whole run. Turning it on or off changes your address, so check again.
2. **Create the server.**
   ```bash
   cd terraform
   terraform plan          # about 13 to add, 0 to change, 0 to destroy
   terraform apply         # this starts the billing
   terraform output -raw dns_records
   ```
   If `apply` hangs and never creates the server, AWS may have no capacity for the server type in that zone
   (`InsufficientInstanceCapacity`, visible in CloudTrail). Stop it and use the next zone:
   `terraform apply -var availability_zone_index=1` (or `2`). After stopping, check that no state lock is left
   (`terraform force-unlock` only if no other run is active) and run `terraform plan` to see what already exists.
   Pass the **same `-var` on every later command** (`output`, `destroy`). Without it the plan targets the other zone
   and can replace or orphan the server, which keeps billing.
   If `plan` complains about the backend, run `terraform init -backend-config=backend.hcl` first.
3. **Update DNS.** In Namecheap, add the three A records (or edit them) with the new IP. **Set the TTL to
   1 minute** (the default is 30 minutes, which made one trial wait 70 minutes). Do it straight after `apply`.
   Wait until `dig +short app.<domain>`, `admin.` and `api.` all print the new IP.
4. **Update `ansible/inventory/hosts.ini`.** Ansible does not read Terraform, so it still has the old IP.
   Get the new line from Terraform:
   ```bash
   cd terraform
   terraform output -raw ansible_inventory_line
   ```
   It prints `channelops-app ansible_host=<NEW IP> ansible_user=ubuntu`.
   > **Two different IPs.** `ansible_host` is the **server's** IP, from this Terraform output. `admin_cidr_blocks`
   > is **your** IP, from `checkip`. Do not paste your own IP into `hosts.ini`.
   Edit `ansible/inventory/hosts.ini` (do **not** copy the example over it) so it reads:
   ```
   [channelops]
   channelops-app ansible_host=<NEW IP> ansible_user=ubuntu ansible_ssh_private_key_file=~/.ssh/channelops
   ```
   Only the IP changes. Keep `ansible_ssh_private_key_file=~/.ssh/channelops` at the end of the line.
   If you skip this, Ansible tries the old address and fails with `UNREACHABLE ... Operation timed out`.
   Then run `../scripts/preflight.sh after` (you are in `deploy/terraform`): it checks the inventory IP, DNS and TTL, the route
   and the SSH port.
5. **Deploy.**
   ```bash
   cd ../ansible
   ansible-playbook site.yml --ask-vault-pass
   ```
   It ends with `SMOKE PASSED` and `failed=0 unreachable=0`. Running it again is safe if it times out.
6. **Check it from outside** with the command in [Step 7](#step-7-check-it-works), then open `https://app.<domain>`.

What is different from the first time:

- **No backup needed** unless you added database migrations since the last deploy. The existing ones are already applied.
- **No image build.** `channelops_release.tag` keeps pointing at the release you published. Tag a new one only if the code changed.
- **No dry run.** `--check` fails early on a blank server and tells you little.
- **Certificates:** each redeploy issues new Let's Encrypt certificates. The limit is 5 a week for the same names, so keep to 3 or 4 redeploys a week.
- **SSH host key warning:** run `ssh-keygen -R <new ip>` and retry.

---

## 4. After deployment

**Deploy a new release:** tag it, then run `deploy/deploy.sh v0.1.5-beta.N`. It gets the latest `main`, checks the docker workflow built the tag,
sets `channelops_release.tag` in `main.yml`, waits for you to type `deploy`, and runs the playbook for the app only (`--check` is a dry run,
`--full` runs everything). If `main.yml` pins image digests, it looks up the four digests for the tag (needs Docker signed in to GHCR) and writes them with it. By hand: set the tag in `main.yml`, then `ansible-playbook site.yml --ask-vault-pass --tags app`.

**Roll back the code:** set the previous tag and run the same command.
The database does not roll back, see [REFERENCE.md](REFERENCE.md#migrations-and-rollback).

**Files from a linked WhatsApp number:** the worker image carries `ffmpeg` (it makes the small preview picture of a photo or video), so
a release needs nothing more. The largest file a person can attach is set by staff on the admin WhatsApp link settings page (Files: photo 16 MB,
video 64, audio 16, document 100 by default). The web server must let such a file through: `nginx_sites` in
`deploy/ansible/roles/nginx/defaults/main.yml` sets `max_body` to `100m` for the api host, so the default 100 MB document limit fits. An existing server keeps the old `25m` until you run `ansible-playbook site.yml --ask-vault-pass --tags nginx`; until then a file over 25 MB is refused by nginx before the app sees it.
Release the api first, then the worker and web together.

**WhatsApp on the official Meta route (customer setup, ADR 0045):**
1. In Meta for Developers create an app with the WhatsApp product and add a phone number (Meta's free test number works for a trial).
2. Copy three values: the phone number ID, a permanent access token (a System User token, not the 24 hour one) and the WhatsApp Business Account ID.
3. In the app's WhatsApp configuration set the webhook callback to `<api address>/api/connectors/whatsapp/webhook` with the verify token from the api's `WHATSAPP_VERIFY_TOKEN`, and subscribe to `messages` and `message_template_status_update`.
4. In ChannelOps open Settings, Integrations, WhatsApp and connect with the three values (the app secret is optional and is then checked for that connection alone).
5. Open Settings, WhatsApp templates and press **Create the notice message**. Its approval shows on the screen without pressing sync.
6. Send to a number that has not written: the delivery shows Waiting for reply; when that person replies the full message arrives, then Delivered and Read show.

Organisations that Meta approval had paused before this release are restored by migration 0149. To see how many were affected before you release, run on the production database (read only): `SELECT count(*) FROM orgs WHERE trial_paused_reason = 'whatsapp_approval_pending';`.
Release order: api first, then worker and web together.

**Look at logs on the server:**
```bash
ssh -i ~/.ssh/channelops ubuntu@<public_ip>
cd /opt/channelops && docker compose ps && docker compose logs --tail 100 api
```

---

## 5. Tear down

```bash
# 1. Delete the app/admin/api (and redis) A records at your DNS provider
# 2. Remove everything Terraform created
cd terraform
terraform apply -var="termination_protection=false"    # lifts the safety lock first
terraform destroy
```

The state bucket, your Supabase database and the GitHub images are not touched.
Keep the state bucket while you may deploy again. Remove it in the final clean-up below.

Check that nothing is left running or billing:

```bash
aws ec2 describe-instances --profile channelops --region ap-south-1 --query 'Reservations[].Instances[].[InstanceId,State.Name]' --output text
aws ec2 describe-addresses --profile channelops --region ap-south-1 --query 'Addresses[].[AllocationId,PublicIp]' --output text
```

The first should show `terminated` or nothing. The second should be empty.

### Final clean-up (when the course is finished)

Do this only after your last `terraform destroy`. Deleting the state bucket deletes Terraform's record of what it built.

1. Delete the state bucket. It has versioning on, so remove every version first:
   ```bash
   export AWS_PROFILE=channelops
   B=<your-bucket-name>
   aws s3api delete-objects --bucket $B --delete "$(aws s3api list-object-versions --bucket $B --query '{Objects: [Versions[],DeleteMarkers[]][] | [].{Key:Key,VersionId:VersionId}}' --output json)"
   aws s3api delete-bucket --bucket $B --region ap-south-1
   ```
   If the first command says there is nothing to delete, skip it and run the second.
2. Delete the IAM access key: AWS Console → IAM → Users → `channelops-deploy` → Security credentials → delete the access key. Delete the user too if you will not use it again.
3. Remove the local copies you no longer need: `terraform/backend.hcl`, `terraform/terraform.tfvars`, `~/.ssh/channelops` and `~/.ssh/channelops.pub`.
4. Optional: revoke the GitHub token (`read:packages`) if you created it only for this.

Your Supabase database and the GitHub images stay until you delete them yourself.

---

## Troubleshooting

- **SSH or Ansible times out**
  Your IP changed. See "Your IP address" above.
- **`pull access denied`**
  The GitHub token is wrong or lacks `read:packages`.
- **Certificate step fails**
  The DNS A records are missing or have not spread yet.
- **`/health/ready` returns 503**
  The JSON says which of `database`, `migrations`, `redis` failed.
- **Sign-in goes nowhere**
  The images were built with the wrong `PUBLIC_API_URL`. Rebuild and release again.
- **`no matching manifest for linux/arm64`**
  That image is old. Use a newer tag.

More: [REFERENCE.md](REFERENCE.md).
