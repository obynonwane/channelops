---
stage: notes
status: final
author: claude
created: 2026-12-11
branch: feat/dev-092-flutterwave-adapter
---

# Flutterwave: what the adapter is built on (plan step 24)

Read from the public documentation on 2026-12-11 (pages labelled "Last updated 13 September 2026"). **API version: v3**
(`https://api.flutterwave.com/v3`). Flutterwave also has a v4 (public beta, OAuth client id and secret); the keys in use
(`FLWPUBK_TEST-…`, `FLWSECK_TEST-…`) are v3 keys, and Flutterwave says v3 stays. Only what the pages state is recorded here.
What they do not say is listed under "Not stated" and is checked in the sandbox run (step 26).

## Endpoints used

+----------------+--------------------------------------------------+--------------------------------------------------+
| Need           | Call                                             | Source                                           |
+================+==================================================+==================================================+
| Hosted         | `POST /v3/payments` with `tx_ref`, `amount`,     | developer.flutterwave.com/api/charge/standard    |
| checkout       | `currency` (defaults to NGN, so send `USD`),     |                                                  |
|                | `redirect_url`, `customer.email`,                |                                                  |
|                | `payment_options: "card"` (only cards can be     |                                                  |
|                | tokenised). Answer: `data.link`.                 |                                                  |
+----------------+--------------------------------------------------+--------------------------------------------------+
| Charge a saved | `POST /v3/tokenized-charges` with `token`,       | /api/tokenized-charges/charge-with-token-1       |
| card           | `email` (must equal the email of the first       |                                                  |
|                | payment), `currency`, `country` (the             |                                                  |
|                | **merchant's** country), `amount`, `tx_ref`.     |                                                  |
+----------------+--------------------------------------------------+--------------------------------------------------+
| Look up by our | `GET                                             | /api/transactions/verify-transaction-with-tx-ref |
| reference      | /v3/transactions/verify_by_reference?tx_ref=…`.  |                                                  |
|                | `data.status` is `successful` when paid;         |                                                  |
|                | `data.card.token` is the saved card.             |                                                  |
+----------------+--------------------------------------------------+--------------------------------------------------+
| Look up by     | `GET /v3/transactions/{id}/verify`               | /api/transactions/verify-transaction             |
| Flutterwave id |                                                  |                                                  |
+----------------+--------------------------------------------------+--------------------------------------------------+
| Refund         | `POST /v3/transactions/{id}/refund`, optional    | /api/transactions/transaction-refund             |
|                | `amount` for a partial refund. Answer            |                                                  |
|                | `data.status` `completed`.                       |                                                  |
+----------------+--------------------------------------------------+--------------------------------------------------+

- Authentication: `Authorization: Bearer <secret key>` (/docs/authentication). Test keys carry `_TEST`; there is no separate base URL.
- Amounts are in major units (dollars), not cents.
- Redirect back from checkout: `status`, `tx_ref`, `transaction_id` (success: `status=successful`; a cancel gives `status=failed`). Never trusted: the payment is looked up by reference.
- A saved card is the `data.card.token` of the verify answer, **not** in the webhook. The token lasts one year.

## Webhooks (/docs/webhooks)

- Authentication is a shared secret: the dashboard "secret hash" is sent in the header `verif-hash`, and the receiver compares it with its own copy. It does **not** sign the body, so a body cannot be proved unchanged. The billing webhook handler already believes a payment only after `lookupPayment` confirms it by our reference and the amount, which is what makes this safe.
- Event `charge.completed` for success and failure alike; the result is `data.status` (`successful` or `failed`). Fields used: `data.id`, `data.tx_ref`, `data.amount`, `data.currency`, `data.status`, `data.processor_response`.
- Answer HTTP 200 within 60 seconds. Retries: 3 times, 30 minutes apart, if retries are switched on in the dashboard. The same event can arrive more than once; the event id used here is `charge.completed:<data.id>:<data.status>`.
- The refund payload has no `event` field and no `tx_ref`, so refunds are not read from the webhook; the refund call answers `completed` itself.

## Decisions that follow

1. **A saved card is read by lookup, not from the webhook.** `lookupPayment` now also returns the saved card (`method`), and the webhook handler saves it once the payment is confirmed. The email is the customer reference; the token is the method reference.
2. **A silent renewal needs Flutterwave's approval.** By default a charge on a saved card answers `pending` with `auth_model: VBVSECURECODE` and a `meta.authorization.redirect` page for the customer (3DS). Charging with no customer action (NOAUTH) must be requested from Flutterwave support. Until the account has it, a renewal is reported as failed with the plain reason "The card needs the customer to confirm the payment", so the normal failure emails, retries and grace period apply and the customer pays by starting a new payment.
3. **A card cannot be updated without a charge.** No page describes saving a card without a payment, and `PUT /v3/tokens/{token}` changes only name, email and phone. `startMethodUpdate` therefore says so in plain words; the billing screens (PR 9) send the customer through a new checkout for the amount due instead.
4. Only USD is accepted: an event or lookup in another currency is not matched to an invoice.

## Not stated (checked in the sandbox)

- That the hosted checkout returns `data.card.token` without a tokenisation switch (the tokenisation page names direct charge and Inline, not Standard).
- Whether tokenised USD charges work in test mode; the one example uses NGN.
- What happens when a `tx_ref` is reused, the numeric rate limits (only HTTP 429 is described), and the going-live page (404).

## Test cards (/docs/testing, test mode only)

Success: Visa 3DS `4187427415564246` exp 09/32 CVV 828 PIN 3310 OTP 12345; Mastercard PIN `5531886652142950` exp 09/32 CVV 564 PIN 3310 OTP 12345.
Decline: `5143010522339965` (Do Not Honour), `5258585922666506` (Insufficient Funds). OTP `5548` is a wrong OTP.

## Checked against the real test mode (2026-12-11)

With the test secret key, `POST /v3/payments` in USD returned a hosted link (`checkout-v2.dev-flutterwave.com/v3/hosted/pay/…`), so the
key authenticates and USD checkout is open on the account. `verify_by_reference` for a reference that was never paid answers "not
found", which the adapter reports as `unknown`. Not yet run: paying on the hosted page with a test card (a card is entered on
Flutterwave's own page), whether that payment returns `data.card.token`, and a charge on the saved token. These are the
remaining parts of plan step 26 and need the billing screens (PR 9) to run end to end.
