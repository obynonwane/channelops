# 0022. The worker starts scheduled api jobs through an internal route

- Status: Proposed
- Date: 2026-12-11
- Issue: #257

## Context
The billing run charges subscriptions through the payment providers (ADR 0021). The providers, the `billing` service and its tests live
in the api. The worker is a separate app with its own database code and mock-only tests, and `CLAUDE.md` keeps the apps self-contained, so
copying the provider adapters and billing logic into the worker would mean two copies of code that moves money. The schedule itself belongs
in the worker, which already owns every repeatable job (BullMQ).

## Decision
- A repeatable worker job only starts the work. It calls an internal api route (`POST /internal/billing/run`) with
  `Authorization: Bearer <INTERNAL_JOB_TOKEN>`. The api does the work.
- The route answers 404 while `INTERNAL_JOB_TOKEN` is unset, and 401 for a wrong token (compared in constant time). The token is a long
  random value held in the api and the worker. The worker reaches the api at `INTERNAL_API_URL`.
- A run must be safe to repeat and to overlap: it takes a database lock, and a charge that is already waiting is refused.
- Internal routes sit under `/internal/` and are not part of the public API contract. The route is reachable only where the api is, so
  it must not be exposed through a public proxy path; the token is the second line of defence, not the first.

## Consequences
- Money-moving code stays in one place and one test suite. The worker stays thin.
- A deploy that forgets the two variables fails visibly in the worker queue and charges nothing.
- The worker now depends on the api being reachable for this job. If the api is down, the job fails and the next hourly run catches up.
- Any later job of this kind (for example a provider reconciliation) follows the same rule instead of inventing another way in.
- Failed guesses at the token are not rate limited; with a long random token this is acceptable, and a proxy-level limit can be added.

## Alternatives considered
- **Copy the billing code into the worker**: two copies of provider and billing logic, against ADR 0021's single interface.
- **A queue the api consumes**: the api runs no BullMQ workers today, and adding one process role is a larger change than one route.
- **A scheduler inside the api process**: every api instance would run it, and there is no existing place for repeatable jobs there.
