# Lint baseline

Measured 2026-11-30 on the branch with ESLint 9.39.5, typescript-eslint 8.74.0 and eslint-plugin-import-x 4.18.1.
Each app's `npm run lint` is `eslint . --max-warnings N`; N below is that ceiling. Lower it when warnings are removed.

+--------+-----------+------------------+------------------+----------------------------+-------+
| App    | Ceiling N | max-lines (>500) | complexity (>10) | routes import the database | other |
+========+===========+==================+==================+============================+=======+
| api    | 347       | 4                | 87               | 256 import statements      | 0     |
+--------+-----------+------------------+------------------+----------------------------+-------+
| worker | 42        | 1                | 41               | n/a                        | 0     |
+--------+-----------+------------------+------------------+----------------------------+-------+
| web    | 121       | 34               | 87               | n/a                        | 0     |
+--------+-----------+------------------+------------------+----------------------------+-------+
| admin  | 19        | 1                | 18               | n/a                        | 0     |
+--------+-----------+------------------+------------------+----------------------------+-------+

Errors (must be zero): import cycles, `any`, cross-app imports. Before this unit the api had 1 cycle group
(`database.ts`, `db/index.ts`, `db/lib/system-settings.ts`) and the worker 1 (`db/index.ts`, `db/lib/system-settings.ts`);
both are fixed by importing from `client.ts` and `schema.ts` (api: `system-settings-table.ts`) instead of the `db/index.ts` barrel. web and admin had none.

## Choosing the complexity limit
All functions measured (threshold 0): api 3,482, worker 839, web 3,233, admin 330 (7,884 in all).

+-------+-------------------+-------+
| Limit | Functions over it | Share |
+=======+===================+=======+
| 10    | 233               | 3.0%  |
+-------+-------------------+-------+
| 15    | 104               | 1.3%  |
+-------+-------------------+-------+
| 20    | 49                | 0.6%  |
+-------+-------------------+-------+

Limit 10 is used: it flags the worst 3 percent, the share the plan called for.

## Checks shown to work (local, then reverted)
- Adding one more database import to an api route: warnings 347 to 348, `npm run lint` exits 1.
- Adding a two-file import cycle: `import-x/no-cycle` error, exit 1.
- Restoring both: exit 0.
- First run of `no-cycle` found nothing, even on a plain two-file cycle, because the plugin silently skips files it cannot
  parse. Fixed by spreading `importX.flatConfigs.typescript.settings` into the config. After the fix it reported exactly the
  3 files my own cycle script had found. A cycle rule that silently finds nothing is worse than none, so this was checked
  before relying on it.
- web: two rule names in existing `eslint-disable` comments (`react-hooks/exhaustive-deps`, `@next/next/no-img-element`)
  are declared as no-ops in `web/eslint.config.mjs` so those comments stay valid; those rules are out of scope.

## Re-baseline after formatting (PR 2)
Prettier (width 120) re-wraps the many long inline style objects, so line counts grew and 20 more web files crossed
500 lines (max-lines 14 to 34). Complexity did not change. The web ceiling therefore moves from 101 to 121, once, in the
formatting pull request, and only for that reason; api (347), worker (42) and admin (19) are unchanged. No function
became more complex and no new file crossed the limit through a code change.

