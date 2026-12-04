#!/usr/bin/env bash
# Prints the real tags the publish job gives an image, one per line.
# Input (environment): TAGS (newline separated, from docker/metadata-action), SHA (the built commit), HEAD_SHA (the
# commit the branch points at now; empty for a tag or manual run). Two runs for quick successive merges can finish out
# of order, so `latest` is applied only when the built commit is still the head.
set -eu

while IFS= read -r tag; do
  if [ -z "$tag" ]; then continue; fi
  case "$tag" in
    *:latest)
      if [ -n "${HEAD_SHA:-}" ] && [ "$HEAD_SHA" != "$SHA" ]; then continue; fi
      ;;
  esac
  printf '%s\n' "$tag"
done <<<"${TAGS:-}"
