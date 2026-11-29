# 0007. Multi-architecture images, pinned by digest

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 7)

## Context
the server is an Arm (Graviton) machine and developers use Apple Silicon. A digest pins the exact bytes, so a tag cannot change under a deploy.

## Decision
build amd64 and arm64 images in GitHub Actions, push them to GHCR, and deploy by release tag plus image digest.

## Consequences
arm64 builds run under emulation and are slow when the web and admin images rebuild (up to about 22 minutes). The browser-facing API address is baked into the web and admin images at build time, so the repository variables must be right before tagging.
