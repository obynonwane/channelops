# 0031. A single-use link can connect a Slack workspace without a ChannelOps login

- Status: Accepted
- Date: 2026-12-24
- Issue: #559

## Context
Only a Slack workspace admin can install an app in a workspace, and many Org Owners are not one. The PRD (section 7) promises that the admin
"does not need a ChannelOps account". Today the install is authorised by the signed-in user: the Slack callback needs a ChannelOps session, and
the signed `state` must belong to that same user and be under 10 minutes old (`consumeOAuthState`). So an emailed link cannot be finished by an
admin who is someone else. To make it work, the proof of who is connecting must come from the link, not from a session.

## Decision
1. An Org Owner or Org Admin can create an **install link** for Slack. The api keeps one row per link in `slack_install_links`: the organisation,
   the optional Space, who made it, an expiry of 7 days, and the SHA-256 of a random 32-byte secret. The secret is shown once, inside the link, and
   is never stored or logged in clear.
2. A link works once. The Slack callback claims it atomically (`used_at` set where it is unused, not cancelled and not expired) before it connects
   the workspace to the link's organisation and Space. If the exchange with Slack fails, the claim is released so the admin can try again until the
   link expires.
3. The link is not an account. It can only do one thing: connect one Slack workspace to the organisation that made it. It does not sign anyone in,
   and the page the admin lands on shows only the workspace name.
4. The owner can see links that are waiting, cancel one at any time, and see which workspace connected through a link. At most 5 links wait per
   organisation.
5. The existing signed-in Connect button keeps its session-bound flow. Only the link path skips the session.

## Alternatives considered
- **Keep the session check and ask the admin to sign up.** Contradicts the PRD promise, and an admin often will not make an account for one click.
- **Make the admin sign in as the sender.** Needs the sender's password. Rejected.
- **Hold the install until the owner confirms.** Safer, but adds a step to every install and the owner already sees and can disconnect the
  workspace. The intent chose connect-then-disconnect. Revisit if abuse appears.
- **A longer or non-expiring link.** Raises the time a leaked link is useful. 7 days covers an admin who is slow to answer.

## Consequences
Whoever holds a live link can connect a Slack workspace of their choosing to the organisation until the link is used, cancelled or expires. What
that gives them is small: the connection holds a bot token from their own workspace, no channel is imported by connecting (the owner picks channels
afterwards), and nothing is sent to it unless the owner sends there. It is visible to the owner and can be disconnected. The link is the secret, so
the message tells the owner to send it only to the admin. Each new platform that wants the same help needs its own decision, not a copy of this one.
A new table and migration (0114), and api and web are released together.
