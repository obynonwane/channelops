# Lint baseline for DEV-076

api ceiling (`--max-warnings`), with the warning mix, measured by `npx eslint .`:

| After | Ceiling | complexity | max-lines | route imports of `drizzle-orm` or `db/*` |
|---|---|---|---|---|
| DEV-074 (start of this unit) | 347 | 87 | 4 | 256 (173 real + 83 `database.js`) |
| PR 1 (rule narrowed, nothing moved) | 264 | 87 | 4 | 173 |
