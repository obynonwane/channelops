#!/usr/bin/env bash
# PreToolUse hook for the Bash tool. It stops the assistant from skipping three steps of the SDLC:
#   - committing on a feat/, fix/, refactor/, chore/ or docs/ branch with no issue reference "(#N)" in the command
#   - merging a pull request (the owner merges)
#   - applying the no-test-needed label (the owner decides that)
# It reads the tool input as JSON on stdin and exits 2 with a message to block. It matches on the command text, so it
# guards against forgetting; it is not a security boundary. Anything it cannot parse passes.
set -u

command="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input", {}).get("command", ""))' 2>/dev/null)" || exit 0
[ -n "$command" ] || exit 0

# A command word: at the start of a line or after ; & | ( so a mention inside a quoted string does not count.
at_command() {
  printf '%s\n' "$command" | grep -Eq "(^|[;&|(])[[:space:]]*$1"
}

block() {
  echo "$1" >&2
  exit 2
}

if at_command 'gh[[:space:]]+pr[[:space:]]+merge([[:space:]]|$)'; then
  block "Blocked: the owner merges pull requests. Tell the owner the PR is ready instead of running gh pr merge."
fi

if at_command 'gh[[:space:]]' && printf '%s' "$command" | grep -Fq 'no-test-needed'; then
  block "Blocked: only the owner applies the no-test-needed label. Say in the PR why no test is possible and ask the owner."
fi

if at_command 'git[[:space:]]+commit([[:space:]]|$)'; then
  if printf '%s' "$command" | grep -Eq -- '--amend' && printf '%s' "$command" | grep -Eq -- '--no-edit'; then
    exit 0
  fi
  branch="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
  case "$branch" in
    feat/* | fix/* | refactor/* | chore/* | docs/*)
      if ! printf '%s' "$command" | grep -Eq '\(#[0-9]+\)'; then
        block "Blocked: the commit message needs the backlog issue number, like (#184), in its subject. Create the issue first if there is none (CONTRIBUTING.md step 1)."
      fi
      ;;
  esac
fi

exit 0
