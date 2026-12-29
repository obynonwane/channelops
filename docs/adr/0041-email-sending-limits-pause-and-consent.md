# 0041. Email sending is limited per domain, can be paused per organisation, and needs a stated consent

- Status: Proposed
- Date: 2026-12-29
- Issue: #769

## Context
Mailbox providers judge a sending domain by its history: bounces, complaints and sudden volume. One customer's bad list can get a domain
blocked or an SES tenant paused, and the customer's announcements are the product. Today nothing limits volume, nothing watches rates,
and the worker's email path ignores the block list. The thresholds are business settings, like prices, not code.

## Decision
- Each sending domain has a daily limit that grows from a staff-set start by a staff-set factor up to a staff-set maximum. A send over it
  is held and goes the next UTC day; the count is claimed atomically so workers cannot pass it.
- Rates are computed from daily send, bounce and complaint counts over 7 days, judged only above a minimum number of sends.
  Crossing the warn thresholds alerts staff; crossing the pause thresholds pauses the organisation's email automatically (a switch turns
  that off). Staff can also pause and resume by hand. The pause is our own flag, not an AWS call.
- Every threshold, limit and recipient is a staff setting in `system_settings`, audited, seeded by migration; a per-organisation limit is
  a row under the same table.
- Adding an email contact needs the adder's confirmation that the people expect to hear from the organisation; who and when is kept.
- A received reply that fails DMARC is rejected only when the sender's policy asks receivers to act.

## Consequences
- A new customer's first large announcement is spread over days, and the note tells the operator why.
- A false alarm can pause a customer until staff resume; the switch and the thresholds limit that.
- More tables and a recurring job to run; the figures are staff-owned, so changing them needs no release.
- API clients that create email contacts must send the consent confirmation.

## Alternatives considered
- **Rely on SES alone (tenant pause, account limits):** rejected: SES pauses after harm is done and gives the customer no plain message.
- **Limits in code or environment variables:** rejected: the owner changes them as the account grows; a release for each change is too slow.
- **A per-send log for exact rates:** rejected: heavy for a small gain; daily counts answer the question.
