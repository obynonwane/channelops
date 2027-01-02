# 0045. The WhatsApp Cloud route sends a short notice template first and the full text when the partner replies

- Status: Accepted
- Date: 2027-01-02
- Issue: #903

## Context
Meta allows a business to send free text only within 24 hours of the person's last message. Outside that window only an
approved template goes out, and a whole announcement cannot sit in one template variable (variables are numbered, cannot
start or end a template, and several characters are refused). Today a send outside the window uses any approved template
with the whole text in one variable and nothing ever sends the full text. Customers also bring their own Meta apps, whose
webhooks are signed with their own App Secret.

## Decision
- Outside the window, the worker sends the approved notice template of the sending connection (`channelops_announcement_notice`,
  sender name and a one-line title) and the delivery becomes `waiting` ("Waiting for reply").
- A reply of any kind from the partner opens the window; the webhook then enqueues the full text for every `waiting`
  delivery of that channel, newest first, one second apart. A `waiting` delivery with no reply after 7 days fails.
- `waiting` does not count as finished for announcement completion.
- Delivery, read and failure marks come from the status webhook and are stored on the delivery, never moving backward.
- A connection may store its own App Secret (encrypted); the webhook verifies with the secret of the connection named in the
  payload and falls back to `WHATSAPP_APP_SECRET`.
- The Graph API version is one setting, `WHATSAPP_GRAPH_VERSION`.

## Consequences
- A partner who has not written first sees a short notice and must reply to read the message; delivery is slower and
  depends on the reply.
- Announcements to such partners stay in "sending" until a reply or 7 days.
- Meta may price or re-categorise the notice template; that is outside ChannelOps credits.
- The webhook reads the payload before verifying it, only to choose which secret to check; nothing in it is trusted
  until the signature passes.

## Alternatives considered
- Put the whole text in the template variable: refused by Meta's variable rules and would need a template per announcement.
- One platform-wide App Secret only: rejects every customer's own Meta app.
- Send the full text without waiting: Meta refuses free text outside the window (error 131047).
