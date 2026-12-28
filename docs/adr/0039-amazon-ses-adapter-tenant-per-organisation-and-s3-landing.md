# 0039. Amazon SES adapter: one tenant per organisation, and received mail lands in S3 before the api reads it

- Status: Accepted
- Date: 2026-12-28
- Issue: #761

## Context
ADR 0036 made the email company swappable and named Amazon SES as a later adapter. The owner needs SES working for sending,
sending domains, bounces and complaints, and received replies (ADR 0037). Three SES facts shape the adapter. SES judges sending
reputation for the whole AWS account unless sending is split into tenants, so one customer's bad list could pause everyone's mail.
SES can deliver received mail only to S3, SNS (small notices) or a function, not to Cloudflare R2. And an SES notice arrives as an
SNS message whose signature is checked with a certificate fetched from AWS, so the check cannot be done from the body alone.

## Decision
- Each organisation is one SES tenant. Its sending domains and its own configuration set belong to that tenant, and the
  configuration set reports bounces and complaints. SES can then pause one organisation's sending without touching the others.
  Mail that belongs to no organisation (our own platform mail) is sent without a tenant.
- The `EmailProvider` interface gains two optional things, both ignored by adapters that do not need them: a `tenant` key
  (an opaque string; the api passes the organisation id) in the options of `send` and `domains.register`, and `parse` may return a
  promise. The api and the worker both await it.
- Received mail lands in a dedicated S3 bucket through an SES receipt rule that also notifies an SNS topic. The adapter's `parse`
  checks the SNS signature and the topic, and its `fetch` reads the message from S3 and parses it. Everything kept stays where it
  is kept today (attachments in R2, text in the database); the S3 copy is short-lived and a bucket rule deletes it after two days.
- The apps reach AWS with the instance's own role (the AWS SDK default credential chain). An access key from the environment is only
  a fallback. The AWS account side (receipt rule, topics, bucket, role) is set up once, from files in `deploy/`, by the owner.
- A customer never brings their own SES key.

## Consequences
- Adding the SES adapter needs new dependencies in the api and worker (the AWS SDK for SES, and a mail parser in the api), and
  a one-time AWS setup that code cannot do for us.
- One tenant per organisation costs $0.005 a month each, and SES will not let one customer's reputation lower another's.
- A paused tenant fails to send until its reputation is reviewed; the customer sees a plain message and staff see the status.
- Received mail sits in S3 for up to two days, then is deleted. It is never the permanent copy.
- A second place (AWS) holds a short-lived copy of partners' mail, so the bucket must be private, encrypted and expire objects.

## Alternatives considered
- **One shared SES setup for all customers:** least work, rejected: one customer can pause sending for all.
- **A separate AWS account per customer:** strongest isolation, rejected: far too much to run and pay for.
- **A function that copies received mail to R2:** keeps S3 out of the picture, rejected: it adds a function to deploy and watch for
  a saving of cents, and S3 is still needed as the landing place for large messages.
- **Mail Manager relay to our own mail server:** rejected: it would make us run an email server.

## Later changes
- 2026-12-28: the decision says the api and worker use the server's own AWS role. The server sets the metadata hop limit to 1
  (`deploy/terraform/main.tf`), so a container cannot read that role. The deploy guide (`deploy/ses/README.md`) therefore uses an
  access key for a dedicated, narrowly scoped IAM user, kept in the Ansible vault, and names the instance role as the option that
  needs the hop limit raised to 2. The adapter is the same either way: it uses the AWS SDK's default credentials.
