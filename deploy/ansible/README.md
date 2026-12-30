# Deploy with Ansible

Puts a release of ChannelOps on the server: pull images, run migrations, start containers, smoke check. First-time setup
(server, DNS, vault, certificates) is in [../README.md](../README.md).

## Deploy a release

1. Tag it and wait for the `docker` workflow to go green. That publishes the images.
2. From the repo root:

   ```bash
   deploy/deploy.sh v0.1.5-beta.19
   ```

   It switches to `main` and pulls it (it stops if you have uncommitted changes), checks the tag's docker workflow
   succeeded (a warning only if `gh` is not signed in), shows the command, and waits for you to type `deploy`. Then it
   sets the tag (and digests) in `group_vars/all/main.yml`, runs the playbook for the app only and asks for the vault
   password. If the playbook fails it puts `main.yml` back. It ends with `SMOKE PASSED` and `failed=0`.

+--------------------------------+--------------------------------------------------------+
| Command                        | What it does                                           |
+================================+========================================================+
| `deploy/deploy.sh`             | deploy the tag already in `main.yml` (no tag check)    |
+--------------------------------+--------------------------------------------------------+
| `deploy/deploy.sh --check`     | dry run, changes nothing                               |
+--------------------------------+--------------------------------------------------------+
| `deploy/deploy.sh --full`      | whole playbook: host, Docker, nginx, certificates, app |
+--------------------------------+--------------------------------------------------------+
| `deploy/deploy.sh --no-update` | skip getting the latest `main`                         |
+--------------------------------+--------------------------------------------------------+

If `main.yml` pins image digests, the script looks up the four for the tag and writes them with it (needs
`docker login ghcr.io`). With none set, it deploys by tag only.

## By hand

```bash
cd deploy/ansible
# set channelops_release.tag (and digests, or leave them empty) in group_vars/all/main.yml
ansible-playbook site.yml --ask-vault-pass --tags app
```

## Check it

```bash
WEB_URL=https://app.<domain> ADMIN_URL=https://admin.<domain> API_URL=https://api.<domain> deploy/scripts/smoke.sh
```

## Roll back

Deploy the previous tag: `deploy/deploy.sh <previous tag>`. The database does not roll back
([../REFERENCE.md](../REFERENCE.md#migrations-and-rollback)).

## If it fails

- **A migration fails:** nothing was replaced and the old version keeps running. The output says why.
- **"could not get a lock":** another session holds a table lock. Restart `api` and `worker`
  (`docker compose restart api worker` in `/opt/channelops`) and deploy again. To have the migration end sessions stuck for
  hours, set `channelops_migrate_end_stuck_hours: 1` in `main.yml` for that deploy, then remove it.
- **`UNREACHABLE`:** the IP in `inventory/hosts.ini` is wrong or the SSH key is not loaded.
