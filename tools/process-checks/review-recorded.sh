#!/usr/bin/env bash
# Fails a pull request whose /code-review is not on record: the body needs the ticked "I ran /code-review" box and
# the pull request needs a comment that starts with "## /code-review" (the dispositions), or a line "No review: <reason>".
# Input (environment): PR_BODY, PR_AUTHOR, and either COMMENTS_FILE (the first line of each comment, one per line),
# COMMENTS_CMD (a command that prints them, or fails), or GITHUB_REPOSITORY, PR_NUMBER and GH_TOKEN for the real lookup.
# Only the first line of a comment is read, so a comment body cannot fake a boundary between comments.
# The body and the comments are untrusted text: they are only read, never run.
# This is an honour-system check: it shows that a review was recorded, not that it covered the latest commit or who
# wrote it. The reader of the PR still reads the review.
set -u

if [ "${PR_AUTHOR:-}" = "dependabot[bot]" ]; then
  echo "review recorded: skipped for dependabot"
  exit 0
fi

body="$(printf '%s' "${PR_BODY:-}" | perl -0777 -pe 's/<!--.*?-->//gs; s/<!--.*\z//s')"

if printf '%s\n' "$body" | grep -Eiq '^[[:space:]]*no review:[[:space:]]*[^[:space:]]'; then
  echo "review recorded: 'No review:' with a reason"
  exit 0
fi

comments() {
  if [ -n "${COMMENTS_FILE:-}" ]; then
    cat "$COMMENTS_FILE"
  elif [ -n "${COMMENTS_CMD:-}" ]; then
    "$COMMENTS_CMD"
  else
    gh api "repos/${GITHUB_REPOSITORY}/issues/${PR_NUMBER}/comments" --paginate --jq '.[] | .body | split("\n")[0]'
  fi
}

if ! printf '%s\n' "$body" | grep -Eq '^[[:space:]]*[-*] \[[xX]\].*/code-review'; then
  cat >&2 <<'MSG'
review recorded: the "I ran /code-review" box in the pull request body is not ticked.
Run /code-review on the pull request, handle the findings, post the dispositions as a comment headed
"## /code-review", then tick the box. For a change with nothing to review, add a line "No review: <reason>".
MSG
  exit 1
fi

if ! first_lines="$(comments)"; then
  echo "review recorded: could not read the pull request's comments (GitHub did not answer); edit the body to re-run the check" >&2
  exit 1
fi

if printf '%s\n' "$first_lines" | grep -Eq '^[[:space:]]*## /code-review'; then
  echo "review recorded: box ticked and a review comment found"
  exit 0
fi

cat >&2 <<'MSG'
review recorded: the box is ticked, but the pull request has no comment starting with "## /code-review".
Post the review's dispositions as a comment with that heading first, then edit the body so this check runs again.
MSG
exit 1
