Reply to the AWS support case for SES production access

Paste everything between the two lines of dashes into the support case as one message. Before you send it, check these:

The 200 messages a day: change it if your expected launch volume is different.
The alert and pause rates: these are today's defaults, and staff can change them in the admin app.
The sample email: it is an example with an invented customer and date.
The contact page sentence: it works only after the contact page is released and support@gatrevo.com can receive mail. Delete that sentence if either is not ready when you send.

--------------------------------------------------

Hello,

Thank you for the review. Here are the details.

What we are building: ChannelOps is a platform for organisations that work with a network of external partners. A team writes one announcement or reminder, ChannelOps delivers it to each partner on the channel that partner uses, including email, and shows the team who has confirmed. Email is one of several channels, and the recipients are always partners the sending organisation already works with.

Website or application URL: https://app.channelops.gatrevo.com/ is the ChannelOps product. Our contact page, Privacy policy and Terms of service are on the same site (https://app.channelops.gatrevo.com/contact, support@gatrevo.com).

Verified sending identity: mail.gatrevo.com in us-east-1, with DKIM, a custom MAIL FROM domain and DMARC in place.

Email type: Transactional. The email is operational: announcements, reminders and confirmations sent to existing partners, plus platform mail to our own users (team invitations, approval notices, scheduled reports). It is not a cold-outreach, prospecting or newsletter tool.

Volume: about 200 messages per day at launch, growing gradually. Each sending domain starts at 200 per day and its limit doubles each day it sends, up to a ceiling we set.

Recipient source: a customer organisation's own team adds recipients, who are partners the organisation already has a working relationship with. Before a contact list can be imported, the sender must confirm that the people on it expect to hear from their organisation by email, and we record who confirmed and when. We do not buy, rent or scrape lists.

Bounce and complaint handling: SES publishes every bounce and complaint to an SNS topic that delivers to our API. A permanent bounce or a complaint adds the address to that organisation's block list immediately, and it receives no further mail from that organisation. Soft bounces are counted, and an address is blocked after repeated soft bounces. Every announcement email carries an unsubscribe link in the footer and the List-Unsubscribe and List-Unsubscribe-Post (one-click) headers, and an unsubscribe adds the address to the block list. We check each organisation's bounce and complaint rates every hour. Staff are alerted at 2% bounces or 0.1% complaints, and that organisation's email is paused automatically at 5% bounces or 0.3% complaints, while other organisations keep sending. Paused mail is held, not dropped, until staff resume it. Each customer organisation has its own SES tenant, so one organisation's reputation cannot affect another's.

Sample email: a typical message, sent on behalf of a customer organisation to its partners.

Subject: Scheduled maintenance on Friday, 18 December

Hello,

Our partner portal will be unavailable on Friday 18 December from 22:00 to 23:00 UTC for scheduled maintenance. No action is needed on your side. If you rely on the portal during that window, please plan around it.

Please confirm that you have seen this message: [Confirm]

You received this message from Acme Corp, a partner of yours. Unsubscribe

Please let us know if you need anything else.

--------------------------------------------------
