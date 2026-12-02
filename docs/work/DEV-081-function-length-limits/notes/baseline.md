# Function-length baseline

Measured 2026-12-02 on `main` at d29d153 (before the DEV-076 branch merges), with each app's own ESLint config and the rule added on the
command line (`--rule`), blank lines and comments skipped. Counts are functions over the limit in non-test files.
Commands are in the last section. Ceilings today: api 130, worker 42, web 121, admin 19.

## max-lines-per-function

| Limit | api | worker | web | admin |
|---|---|---|---|---|
| over 50 | 46 | 25 | 241 | 26 |
| over 80 | 9 | 11 | 181 | 23 |
| over 120 | 3 | 4 | 149 | 20 |
| over 200 | not measured | not measured | 88 | 13 |
| over 300 | not measured | not measured | 33 | 5 |

Test files over the same limits: api 46 / 9 / 4, worker 21 / 11 / 3, web 5 / 2 / 0, admin 0. A `describe` callback is one long function by
design, so tests are excluded from the rule.

Reading it: in api and worker a limit of 80 flags 9 and 11 functions, a size a cleanup can absorb. In web and admin the functions are React
components and pages, and even 120 flags 149 and 20, so they need a higher limit or a different rule (see the intent's open question).

## Other rules (non-test files)

| Rule | api | worker | web | admin |
|---|---|---|---|---|
| max-depth 4 | 2 | 6 | 0 | 0 |
| max-params 5 | 1 | 3 | 0 | 0 |
| cognitive complexity | not measured | not measured | not measured | not measured |
| duplicate code | not measured | not measured | not measured | not measured |

Cognitive complexity needs `eslint-plugin-sonarjs` and duplicate code needs `jscpd`; neither is a dependency, and adding one needs the
owner's approval. The measurement is part of the spec once they are chosen.

## Caveat
On the DEV-076 branch (4343463) the api has 7 functions over 80 lines and 3 over 120, because that work moved logic out of route handlers.
Re-measure after DEV-076 merges, before the plan fixes the ceilings.

## Commands
`cd <app> && npx eslint . --rule '{"max-lines-per-function":["warn",{"max":80,"skipBlankLines":true,"skipComments":true}]}' -f json`, then
count messages whose `ruleId` is `max-lines-per-function` in files that are not under `__tests__` or named `*.test.*`. Same pattern for
`max-depth` (`["warn",4]`) and `max-params` (`["warn",5]`).
