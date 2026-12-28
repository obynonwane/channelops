# Production access request text

Paste into SES, Account dashboard, Request production access (us-east-1). Fill in the bracketed parts with real figures.
Describe the platform as it is; AWS reviews the answers and a vague or false one is refused.

- **Mail type:** Transactional
- **Website URL:** `https://<your web address>`
- **Use case description:**

  ChannelOps is a multi-tenant B2B platform that lets an organisation send one announcement to the external partners it works
  with, across several channels including email, and track who confirmed. Email is sent on behalf of each customer
  organisation from that organisation's own verified domain (DKIM signed, with a custom return address), and from our own
  address for platform mail (invitations to a team, approval notices, scheduled reports). Each customer organisation has
  its own tenant and configuration set in SES so one organisation's reputation cannot affect another's.

  Recipients are people the customer organisation already works with and has added as a partner contact. We expect
  [expected messages a day] at launch.

- **How you handle bounces and complaints:** Amazon SES publishes every bounce and complaint to an SNS topic that delivers to
  our api. A permanent bounce or a complaint adds the address to that organisation's block list at once, and no further mail is
  sent to it by that organisation. Soft bounces are recorded. Staff can pause one organisation's sending without
  affecting the others.
- **How you build your recipient list:** Recipients are added by the customer organisation's own team, for partners with whom
  they have a working relationship. We do not buy or scrape lists.
- **Additional contact addresses:** [an address that is read daily]
