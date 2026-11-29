# 0009. Self-host the fonts

- Status: Accepted
- Recorded: 2026-11-29, carried over unchanged from deploy/DECISIONS.md (decision 9)

## Context
the web image build failed twice in CI because Google Fonts timed out, then returned a response the loader could not read.

## Decision
load the fonts from npm packages (`@fontsource-variable/*`) instead of downloading them from Google during the build.

## Consequences
the fonts are part of the app and served from our own server.
