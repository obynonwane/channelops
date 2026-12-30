# Function-length baseline

Measured 2026-12-02 on `main` at d29d153 (before the DEV-076 branch merges), with each app's own ESLint config and the rule added on the
command line (`--rule`), blank lines and comments skipped. Counts are functions over the limit in non-test files.
Commands are in the last section. Ceilings today: api 130, worker 42, web 121, admin 19.

## max-lines-per-function

+----------+--------------+--------------+-----+-------+
| Limit    | api          | worker       | web | admin |
+==========+==============+==============+=====+=======+
| over 50  | 46           | 25           | 241 | 26    |
+----------+--------------+--------------+-----+-------+
| over 80  | 9            | 11           | 181 | 23    |
+----------+--------------+--------------+-----+-------+
| over 120 | 3            | 4            | 149 | 20    |
+----------+--------------+--------------+-----+-------+
| over 200 | not measured | not measured | 88  | 13    |
+----------+--------------+--------------+-----+-------+
| over 300 | not measured | not measured | 33  | 5     |
+----------+--------------+--------------+-----+-------+

Test files over the same limits: api 46 / 9 / 4, worker 21 / 11 / 3, web 5 / 2 / 0, admin 0. A `describe` callback is one long function by
design, so tests are excluded from the rule.

Reading it: in api and worker a limit of 80 flags 9 and 11 functions, a size a cleanup can absorb. In web and admin the functions are React
components and pages, and even 120 flags 149 and 20, so they need a higher limit or a different rule (see the intent's open question).

## Other rules (non-test files)

+----------------------+--------------+--------------+--------------+--------------+
| Rule                 | api          | worker       | web          | admin        |
+======================+==============+==============+==============+==============+
| max-depth 4          | 2            | 6            | 0            | 0            |
+----------------------+--------------+--------------+--------------+--------------+
| max-params 5         | 1            | 3            | 0            | 0            |
+----------------------+--------------+--------------+--------------+--------------+
| cognitive complexity | not measured | not measured | not measured | not measured |
+----------------------+--------------+--------------+--------------+--------------+
| duplicate code       | not measured | not measured | not measured | not measured |
+----------------------+--------------+--------------+--------------+--------------+

Cognitive complexity needs `eslint-plugin-sonarjs` and duplicate code needs `jscpd`; neither is a dependency, and adding one needs the
owner's approval. The measurement is part of the spec once they are chosen.

## Re-measured on main at 13dd01e (after DEV-076 merged)

Ceilings today: api 84, worker 42, web 121, admin 19.

+----------------+-----+--------------+-----+-------+
| Rule           | api | worker       | web | admin |
+================+=====+==============+=====+=======+
| lines over 50  | 44  | 25           | 242 | 26    |
+----------------+-----+--------------+-----+-------+
| lines over 80  | 7   | 11           | 182 | 23    |
+----------------+-----+--------------+-----+-------+
| lines over 120 | 3   | 4            | 150 | 20    |
+----------------+-----+--------------+-----+-------+
| lines over 200 | 1   | not measured | 89  | 13    |
+----------------+-----+--------------+-----+-------+
| lines over 300 | 0   | not measured | 34  | 5     |
+----------------+-----+--------------+-----+-------+
| max-depth 4    | 1   | 6            | 0   | 0     |
+----------------+-----+--------------+-----+-------+
| max-params 5   | 2   | 3            | 0   | 0     |
+----------------+-----+--------------+-----+-------+

The 12 offenders PR 1 fixes: api `routes/connectors/slack.ts:276` (depth), `repositories/whatsapp.ts:52` and `services/announcement.ts:214`
(parameters); worker `processors/ack-escalation.ts:109`, `processors/announcement.ts:250` and `:266`, `processors/channel-dispatch.ts:310`,
`senders/discord.ts:41` and `:68` (depth), `processors/correction.ts:103`, `senders/email.ts:59`, `senders/sms.ts:3` (parameters).
The 2026-12-02 table above (main at d29d153) is kept for the record. The ceilings in the plan are set from this table.

## Ceilings set when the rules were switched on (PR 2)

+--------+--------+---------------+-------------+-----------------------+
| App    | Before | New offenders | Ceiling now | Function length limit |
+========+========+===============+=============+=======================+
| api    | 84     | 7             | 91          | 80                    |
+--------+--------+---------------+-------------+-----------------------+
| worker | 42     | 10            | 52          | 80                    |
+--------+--------+---------------+-------------+-----------------------+
| web    | 121    | 89            | 210         | 200                   |
+--------+--------+---------------+-------------+-----------------------+
| admin  | 19     | 13            | 32          | 200                   |
+--------+--------+---------------+-------------+-----------------------+

The rise is exactly the count of functions over the new limit, the one-time adoption step the spec allows. The worker has 10, not 11, because
PR 1's refactor split one long function. `max-depth` and `max-params` are errors, so they add nothing to any ceiling.

## Cognitive complexity (PR 3)

`eslint-plugin-sonarjs` 4.2.2 (published 2026-09-28; the owner approved it by name on 2026-12-02), exact-pinned as a dev dependency in
each app, `sonarjs/cognitive-complexity` at 15, source files only.

+--------+--------+---------------+-------------+
| App    | Before | New offenders | Ceiling now |
+========+========+===============+=============+
| api    | 91     | 18            | 109         |
+--------+--------+---------------+-------------+
| worker | 52     | 14            | 66          |
+--------+--------+---------------+-------------+
| web    | 210    | 21            | 231         |
+--------+--------+---------------+-------------+
| admin  | 32     | 4             | 36          |
+--------+--------+---------------+-------------+

## Copied code (PR 4)

`jscpd` 5.4.3 (published 2026-11-08; the owner approved it by name on 2026-12-02), pinned in `tools/jscpd/package.json` and run
from `tools/jscpd/package-lock.json` (see the plan's deviations log), not an app dependency. Settings in each app's `.jscpd.json`: `src` only, at least 10 lines and 100 tokens, tests and
`db/schema.ts` ignored. The threshold is the measured share of duplicated lines, rounded up to one decimal.

+--------+-------+--------+------------------+-------+-----------+
| App    | Files | Clones | Duplicated lines | Share | Threshold |
+========+=======+========+==================+=======+===========+
| api    | 207   | 9      | 138              | 0.49% | 0.5       |
+--------+-------+--------+------------------+-------+-----------+
| worker | 51    | 1      | 26               | 0.38% | 0.4       |
+--------+-------+--------+------------------+-------+-----------+
| web    | 163   | 123    | 5,110            | 8.17% | 8.2       |
+--------+-------+--------+------------------+-------+-----------+
| admin  | 18    | 7      | 151              | 2.20% | 2.2       |
+--------+-------+--------+------------------+-------+-----------+

`api` and `worker` each carry a copy of `lib/safe-fetch.ts`; jscpd runs per app, so that pair is not seen. A threshold is a percentage, so
new code that is not copied lowers the share and leaves room for later copies, so the threshold only tightens when a change lowers it by hand.

## Commands
`cd <app> && npx eslint . --rule '{"max-lines-per-function":["warn",{"max":80,"skipBlankLines":true,"skipComments":true}]}' -f json`, then
count messages whose `ruleId` is `max-lines-per-function` in files that are not under `__tests__` or named `*.test.*`. Same pattern for
`max-depth` (`["warn",4]`) and `max-params` (`["warn",5]`).
