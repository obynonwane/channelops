# 0026. Images are published only when a release tag is pushed

- Status: Proposed
- Date: 2026-12-20
- Issue: #391

## Context
ADR 0019 publishes `sha-<commit>` and `latest` for every merge to `main`. Each merge builds four multi-arch images, and the registry keeps each one: per-architecture manifests with no tag, and old `latest` builds that lose the tag when `latest` moves. Nothing deploys from them, because deployments pin a `v*` release tag and digest (ADR 0007). The packages page fills with untagged versions that nobody uses.

## Decision
The `docker` workflow pushes to the registry only for a `v*` tag. Pull requests keep building without pushing, to catch Dockerfile breakage. A push to `main` and a manual run publish nothing, and `latest` is no longer created. The gate in ADR 0019 (build beside the checks, `pending-<commit>`, retag after the checks pass, discard on failure) is unchanged and now applies to tags only. `deploy/docker-compose.yml` requires `GHCR_TAG` instead of defaulting to `latest`.

## Alternatives considered
- **Keep publishing every merge and delete old versions on a schedule.** Keeps a ready image for any commit, but the cleanup has to avoid deleting manifests that tagged images still need, and it deletes registry data on a timer.
- **Publish `latest` only.** Fewer versions, but still one per merge and no immutable name to deploy.

## Consequences
The registry holds one image set per release. A merge to `main` runs no workflow of its own; the checks run on the pull request and again on the tag. Trying a commit that is not tagged needs a tag (for example a release candidate such as `v0.2.0-rc1`), which costs a full build. Untagged versions that already exist are cleaned up once by the owner, by hand.
