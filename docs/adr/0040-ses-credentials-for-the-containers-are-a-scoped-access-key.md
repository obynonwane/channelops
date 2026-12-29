# 0040. The api and worker reach SES with a scoped access key, not the server's role

- Status: Accepted
- Date: 2026-12-28
- Issue: #761

## Context
ADR 0039 says the api and worker reach AWS with the instance's own role, through the AWS SDK's default credential chain, and that an
access key is only a fallback. The apps run as Docker containers, and `deploy/terraform/main.tf` sets the instance metadata hop limit
to 1 on purpose, so a container cannot read the server's role. The server also has no role or instance profile in Terraform today.
Following ADR 0039 as written would mean raising the hop limit to 2, which lets every container on the server (including any that
runs customer-influenced code paths) read the server's credentials, and adding an IAM role to Terraform.

## Decision
- The api and worker use an access key for a dedicated IAM user (`channelops-ses`) that can only do what the adapter does: send,
  manage sending domains and their tenants, and read received mail from the one bucket. The key lives in the Ansible vault
  (`vault_api_extra_env`, `vault_worker_extra_env`) and reaches the containers as `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`.
- The adapter does not change: it uses the SDK's default credential chain, so a role works the day the hop limit and Terraform allow it.
- The deploy guide names the instance role as the other option and says what it needs. The metadata hop limit stays at 1.
- The key is rotated when someone with access to the vault leaves, and the user has no other permission.

## Consequences
- One long-lived secret to protect and rotate, in exchange for leaving the server's metadata protection as it is.
- No Terraform change and no new risk for other containers.
- Moving to the instance role later is a Terraform change plus a settings change; no code change.

## Alternatives considered
- **Instance role with the hop limit raised to 2:** no stored secret, rejected for now: it widens what every container can read
  and needs an IAM role and profile added to Terraform first.
- **A role assumed with temporary credentials by the containers:** needs a way to obtain the first credentials, which is the
  same problem.

## Later changes
- 2026-12-29: the IAM user and policy are created as `channelops-messaging`, not `channelops-ses`, so an SMS permission can join the same policy later. The access-key decision above is unchanged.
