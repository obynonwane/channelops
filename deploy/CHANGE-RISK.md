# Which changes can be rolled back, and what each needs first

There is one environment, the server, and no staging copy. So the testing bar is set by how a change can be undone, not
by how small the diff looks. The ideas come from polyscope's `docs/testing.md` (changes that can be canaried versus those
that cannot); the facts below are this project's, taken from `REFERENCE.md` and the ADRs.

+--------------------+--------------------------------------+---------------------------------------+------------------+
| Change             | Undo                                 | Cannot be undone                      | Needed before    |
|                    |                                      |                                       | merging          |
+====================+======================================+=======================================+==================+
| **App code** (a    | Deploy the previous tag              | Anything the new code already wrote   | `ci` green. api  |
| release tag)       | (`channelops_release`,               | to the database.                      | and web released |
|                    | `--tags app`). On a failed pull or   |                                       | together if the  |
|                    | migration step Ansible restores      |                                       | API contract     |
|                    | `.env.previous`, so the release that |                                       | changed.         |
|                    | was running keeps running.           |                                       |                  |
+--------------------+--------------------------------------+---------------------------------------+------------------+
| **Database         | A `down` migration exists for every  | One release back is safe only when    | Working DOWN.    |
| migration**        | migration, but read its SQL first:   | migrations add things. Dropping or    | Replays on an    |
|                    | it can delete data.                  | renaming a column or table, changing  | empty database   |
|                    |                                      | a type, or a required column without  | (CI checks       |
|                    |                                      | a default is not safe to roll back.   | this). For a     |
|                    |                                      |                                       | destructive      |
|                    |                                      |                                       | change: a        |
|                    |                                      |                                       | Supabase backup  |
|                    |                                      |                                       | first, and a     |
|                    |                                      |                                       | stated           |
|                    |                                      |                                       | fix-forward plan |
|                    |                                      |                                       | in the PR.       |
+--------------------+--------------------------------------+---------------------------------------+------------------+
| **Terraform        | Another apply. The state lives in    | A rebuilt server has a new IP, so DNS | Read the         |
| (infrastructure)** | S3.                                  | (Namecheap, by hand) and `hosts.ini`  | `terraform plan` |
|                    |                                      | must be updated. Redis data does not  | and name what it |
|                    |                                      | survive a destroy. Termination        | destroys or      |
|                    |                                      | protection is on.                     | replaces in the  |
|                    |                                      |                                       | PR.              |
+--------------------+--------------------------------------+---------------------------------------+------------------+
| **Security group   | Another apply.                       | Nothing, but the exposure is live     | Say in the PR    |
| or open ports**    |                                      | from the first apply: the security    | why the port is  |
|                    |                                      | group is the only network gate (no    | needed. Check    |
|                    |                                      | server-side firewall).                | from outside     |
|                    |                                      |                                       | after the apply. |
|                    |                                      |                                       | Trivy config     |
|                    |                                      |                                       | scan green.      |
+--------------------+--------------------------------------+---------------------------------------+------------------+
| **Ansible role or  | Run again with the old values; the   | A config that was valid but wrong     | Run twice (the   |
| config template**  | roles are safe to repeat.            | keeps serving until noticed.          | second run       |
|                    |                                      |                                       | changes          |
|                    |                                      |                                       | nothing). The    |
|                    |                                      |                                       | monitoring role  |
|                    |                                      |                                       | validates its    |
|                    |                                      |                                       | settings files   |
|                    |                                      |                                       | with the tool's  |
|                    |                                      |                                       | own checker      |
|                    |                                      |                                       | before starting. |
+--------------------+--------------------------------------+---------------------------------------+------------------+
| **Monitoring       | Stop its separate Compose project.   | Nothing: it can never remove or block | Settings         |
| stack**            |                                      | the app project.                      | validated by the |
|                    |                                      |                                       | role.            |
+--------------------+--------------------------------------+---------------------------------------+------------------+
| **DNS records**    | Edit them back.                      | Caches keep the old answer until the  | Set a short TTL  |
|                    |                                      | TTL ends.                             | before a planned |
|                    |                                      |                                       | change.          |
+--------------------+--------------------------------------+---------------------------------------+------------------+

## Rules that follow

1. A change in the left column whose "cannot be undone" cell is not empty names that risk in the PR's "Not verified"
   or "Release impact" section.
2. Read the migrations before every release, and take a backup before one that is not additive (`REFERENCE.md`,
   "Migrations and rollback").
3. A fix for a failed release goes forward in a new release; the database does not roll back with the code.
4. If an incident shows a change type is riskier than this table says, update the table in the same PR as the fix.

The rules above are a proposal from reading polyscope's testing doc; the owner decides whether to keep them.
