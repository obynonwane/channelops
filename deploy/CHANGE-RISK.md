# Which changes can be rolled back, and what each needs first

There is one environment, the server, and no staging copy. So the testing bar is set by how a change can be undone, not
by how small the diff looks. The ideas come from polyscope's `docs/testing.md` (changes that can be canaried versus those
that cannot); the facts below are this project's, taken from `REFERENCE.md` and the ADRs.

| Change | Undo | Cannot be undone | Needed before merging |
| --- | --- | --- | --- |
| **App code** (a release tag) | Deploy the previous tag (`channelops_release`, `--tags app`). On a failed pull or migration step Ansible restores `.env.previous`, so the release that was running keeps running. | Anything the new code already wrote to the database. | `ci` green. api and web released together if the API contract changed. |
| **Database migration** | A `down` migration exists for every migration, but read its SQL first: it can delete data. | One release back is safe only when migrations add things. Dropping or renaming a column or table, changing a type, or a required column without a default is not safe to roll back. | Working DOWN. Replays on an empty database (CI checks this). For a destructive change: a Supabase backup first, and a stated fix-forward plan in the PR. |
| **Terraform (infrastructure)** | Another apply. The state lives in S3. | A rebuilt server has a new IP, so DNS (Namecheap, by hand) and `hosts.ini` must be updated. Redis data does not survive a destroy. Termination protection is on. | Read the `terraform plan` and name what it destroys or replaces in the PR. |
| **Security group or open ports** | Another apply. | Nothing, but the exposure is live from the first apply: the security group is the only network gate (no server-side firewall). | Say in the PR why the port is needed. Check from outside after the apply. Trivy config scan green. |
| **Ansible role or config template** | Run again with the old values; the roles are safe to repeat. | A config that was valid but wrong keeps serving until noticed. | Run twice (the second run changes nothing). The monitoring role validates its settings files with the tool's own checker before starting. |
| **Monitoring stack** | Stop its separate Compose project. | Nothing: it can never remove or block the app project. | Settings validated by the role. |
| **DNS records** | Edit them back. | Caches keep the old answer until the TTL ends. | Set a short TTL before a planned change. |

## Rules that follow

1. A change in the left column whose "cannot be undone" cell is not empty names that risk in the PR's "Not verified"
   or "Release impact" section.
2. Read the migrations before every release, and take a backup before one that is not additive (`REFERENCE.md`,
   "Migrations and rollback").
3. A fix for a failed release goes forward in a new release; the database does not roll back with the code.
4. If an incident shows a change type is riskier than this table says, update the table in the same PR as the fix.

The rules above are a proposal from reading polyscope's testing doc; the owner decides whether to keep them.
