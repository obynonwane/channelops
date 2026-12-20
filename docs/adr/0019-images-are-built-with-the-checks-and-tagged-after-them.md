# 0019. Images are built alongside the checks and given their real tags only after the checks pass

- Status: Proposed
- Date: 2026-12-04
- Issue: #186

## Context
A publish run (push to `main`, a `v*` tag, a manual run) took about 6 minutes because the image builds waited for every
`ci` job: the checks took about 2 min 45 s and the builds about 3 min 20 s (run 47280282995). The rule that nothing is
published unless the checks pass has to stay. ADR 0007 decides that images are built for amd64 and arm64, pushed to GHCR and
deployed by release tag and digest; it does not say when the tags are created.

## Decision
The build runs at the same time as the checks and pushes only `pending-<commit>`. A `publish` job adds `sha-<commit>`,
`latest` and the release tag with `imagetools create` once the checks and the build have both passed, so the digest does not
change. `latest` moves only if the built commit is still the head of the branch. If the checks fail, a `discard` job deletes
the image version that only carries the pending tag. Deployments pin a release tag and digest and never use a `pending-` tag.

## Later changes
- ADR 0026: publishing now happens only for a `v*` tag; a push to `main` and a manual run publish nothing, `latest` is no longer created, and `tools/ci/select-tags.sh` is removed.

## Consequences
A publish run takes about as long as the slower of the checks and the builds. Cost: for the minutes the checks run, an image
that has not passed them is in the registry under a tag nothing deploys from; if the `discard` job fails, one stays. Two more
jobs and a small tested script (`tools/ci/select-tags.sh`) are part of the pipeline. Untagged per-architecture manifests that
belong to a discarded image can remain until the registry's own cleanup removes them.
