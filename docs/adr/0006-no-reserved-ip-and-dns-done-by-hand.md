# 0006. No reserved IP, and DNS done by hand

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 6)

## Context
AWS bills every public IPv4 address by the hour, so reserving one between runs would add about 0.12 USD a day while nothing is running, and copying three records takes a minute.

## Decision
The Elastic IP is created and destroyed with the stack, and the DNS records are copied into Namecheap by hand after each `apply`. `terraform output -raw dns_records` prints exactly what to paste.

## Consequences
Every rebuild has a new IP, so DNS and `hosts.ini` must be updated each time, and the demo includes a wait for DNS to spread (set a short TTL).
