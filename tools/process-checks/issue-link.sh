#!/usr/bin/env bash
# Fails a pull request whose body links no backlog issue.
# Input (environment): PR_BODY, PR_AUTHOR, and either ISSUE_LOOKUP (a command that prints "issue" or "pr" for a number,
# or exits non-zero when there is none) or GITHUB_REPOSITORY with GH_TOKEN for the real lookup.
# The body is untrusted text: it is only ever read from the environment and never run.
set -u

if [ "${PR_AUTHOR:-}" = "dependabot[bot]" ]; then
  echo "issue link: skipped for dependabot"
  exit 0
fi

# Prints issue, pr, missing (no such number) or error (the lookup itself failed).
lookup() {
  if [ -n "${ISSUE_LOOKUP:-}" ]; then
    "$ISSUE_LOOKUP" "$1" 2>/dev/null || echo missing
    return
  fi
  local out
  if out="$(gh api "repos/${GITHUB_REPOSITORY}/issues/$1" --jq 'if .pull_request then "pr" else "issue" end' 2>&1)"; then
    echo "$out"
  elif printf '%s' "$out" | grep -q 'HTTP 404'; then
    echo missing
  else
    echo error
  fi
}

body="$(printf '%s' "${PR_BODY:-}" | perl -0777 -pe 's/<!--.*?-->//gs')"

for number in $(printf '%s\n' "$body" | grep -Eio '(^|[^[:alnum:]_])(closes|fixes|resolves|refs) +#[0-9]+' | grep -Eo '[0-9]+'); do
  kind="$(lookup "$number")"
  if [ "$kind" = "issue" ]; then
    echo "issue link: #$number is an issue"
    exit 0
  fi
  if [ "$kind" = "error" ]; then
    echo "issue link: could not look up #$number (GitHub did not answer); re-run the check" >&2
  else
    echo "issue link: #$number is not an issue of this repository" >&2
  fi
done

if printf '%s\n' "$body" | grep -Eiq '^[[:space:]]*no issue:[[:space:]]*[^[:space:]]'; then
  echo "issue link: 'No issue:' with a reason"
  exit 0
fi

cat >&2 <<'EOF'
issue link: the pull request body links no backlog issue.
Add "Refs #N" (or "Closes #N") where N is the issue number, or a line "No issue: <reason>".
Create the issue first if there is none (CONTRIBUTING.md step 1).
EOF
exit 1
