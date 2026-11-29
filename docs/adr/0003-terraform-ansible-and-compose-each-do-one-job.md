# 0003. Terraform, Ansible and Compose each do one job

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 3)

## Context
each tool is good at one thing. Terraform tracks what exists and can destroy it cleanly. Ansible is repeatable and safe to run again. Compose describes the services the same way locally and on the server.

## Decision
Terraform creates the infrastructure, Ansible configures the server, and Docker Compose runs the services.

## Consequences
three tools to learn and explain, and they do not talk to each other. Ansible reads its server address from `inventory/hosts.ini`, which must be updated by hand after every rebuild. If it is not, Ansible tries the old address and fails with the same "Operation timed out" message as a firewall problem.
