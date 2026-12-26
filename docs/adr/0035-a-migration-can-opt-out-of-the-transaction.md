# 0035. A migration can opt out of the transaction, for index work only

- Status: Accepted
- Date: 2026-12-26
- Issue: #669

## Context
`CLAUDE.md` says every migration runs in a transaction so a partial apply is impossible, and also that index additions use `CREATE INDEX CONCURRENTLY` in production. PostgreSQL refuses `CONCURRENTLY` inside a transaction, so the two rules could not both be followed.

## Decision
1. A migration file whose first line is `-- NO TRANSACTION` runs each statement of UP, and of DOWN, on its own outside a transaction. Statements end with `;` at the end of a line; `--` comment lines and a comment after a `;` are ignored; a `$$` body is refused.
2. Such a file is not atomic. It holds index work only, every statement is safe to run again (`IF NOT EXISTS`, `IF EXISTS`), and after a failure the invalid index is dropped and the migration run again.
3. All other migrations stay in one transaction, as before. The tracking row is written after the last statement.

## Alternatives considered
- **Build indexes by hand before a deploy.** Works, but nothing in the repository replays it on an empty database.
- **Make every migration non-transactional.** Gives up the guarantee that makes a failed migration safe to retry.

## Consequences
Large-table index builds no longer lock writes. The guarantee "partial applies are impossible" holds except in a marked file, and `CLAUDE.md` says so.
