# Data step: move organisations off a removed plan

Run once by the owner on the live database, after the api release is deployed. I never run it.

Check first:

```sql
SELECT id, name, plan FROM orgs WHERE plan NOT IN ('trial', 'seat');
```

If the rows are expected, move them:

```sql
UPDATE orgs SET plan = 'seat' WHERE plan NOT IN ('trial', 'seat');
```

Until it runs, the api behaves the same for these organisations: it only ever compares a plan to `'trial'`.
