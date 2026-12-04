# 0007. Multi-architecture images, pinned by digest

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 7)

## Context
the server is an Arm (Graviton) machine and developers use Apple Silicon. A digest pins the exact bytes, so a tag cannot change under a deploy.

## Decision
Build amd64 and arm64 images in GitHub Actions, push them to GHCR, and deploy by release tag plus image digest.

## Consequences
Arm64 builds run under emulation and are slow when the web and admin images rebuild (up to about 22 minutes). The browser-facing API address is baked into the web and admin images at build time, so the repository variables must be right before tagging.

## Later changes
- 2026-12-04: the Dockerfiles compile on the build machine's own CPU, so the Consequences note about emulation no longer describes where build time goes (measured on run 47280282995: copying and exporting layers). The images are built alongside the checks and given their real tags afterwards (DEV-086).
