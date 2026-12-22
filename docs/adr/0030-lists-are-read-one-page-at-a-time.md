# 0030. Every list that can grow is read one page at a time, and a test enforces it

- Status: Proposed
- Date: 2026-12-22
- Issue: #503

## Context
Most list reads (announcements, channels, partners, reminders, the suppression list, segment matches, a connection's channels) return every
row and the pages render every row. Cost and response size grow with the customer's data, some lists silently stop at a fixed number
(conversations at 100, activity at 200), and segment matching runs over every partner in the organisation in the api's memory. The
channel picker (DEV-153) already solved this for one list with keyset paging.

## Decision
1. A list read takes `limit` (1 to 100, default 50) and an optional `cursor`, and answers its existing key plus `nextCursor` (or null) and,
   on the first page only, `total` for the current search and filters. A read with no `limit` returns the first page, never everything.
2. Paging is keyset (a sort value, then `id`), not offset. Search and filters run in the database.
3. One api helper (`src/lib/paging.ts`) holds the cursor and page rules; repositories hold the queries (ADR 0017).
4. A test scans the repositories' exported `list*` functions and fails for a tenant list with no limit, unless it is on an allowlist
   with a written reason. A new unbounded list must be added there on purpose.

## Alternatives considered
- **Offset and page numbers.** Simple, but rows shift while people send, so a page can repeat or skip a row, and deep offsets are slow.
- **Leave small lists alone.** They are small today; the guard exists because "small" stops being true without anyone noticing.
- **A lint rule instead of a test.** It cannot see which tables are tenant tables or whether a query is bounded by its own filter.

## Consequences
Outside API callers that read a list without `limit` now get the first 50 rows and must follow `nextCursor`; this is stated in the PRD API
section and the release notes. Each new list read needs a limit, a cursor and an index for its sort order. Search is `ILIKE` with no
trigram index; revisit if a search proves slow.
