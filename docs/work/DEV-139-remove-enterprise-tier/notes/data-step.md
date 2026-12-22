# Data step: move organisations off a removed plan

Run by the owner on the live database. I never run it. Run the check below before the release is deployed: an organisation billed outside the platform (for example on an offline contract) would otherwise be offered the self-serve checkout once the billing page loses its "managed by ChannelOps" card. Run the update after the release, or before it if the check returns rows.

Check first:

```sql
SELECT id, name, plan FROM orgs WHERE plan NOT IN ('trial', 'seat');
```

If the rows are expected, move them:

```sql
UPDATE orgs SET plan = 'seat' WHERE plan NOT IN ('trial', 'seat');
```

Until it runs, the api behaves the same for these organisations: it only ever compares a plan to `'trial'`.
