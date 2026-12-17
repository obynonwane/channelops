#!/usr/bin/env bash
# PreToolUse hook for the Bash tool. It stops the assistant from skipping four steps of the SDLC:
#   - committing on a feat/, fix/, refactor/, chore/ or docs/ branch with no issue reference "(#N)" in the command
#   - merging a pull request unless every check is green, and merging with --admin (ADR 0023)
#   - applying the no-test-needed label (the owner decides that)
#   - pushing commits that the secret scan (gitleaks, with .gitleaks.toml) flags; CI runs the same scan after the push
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
  if printf '%s' "$command" | grep -Eq -- '(^|[[:space:]])--admin([[:space:]]|$)'; then
    block "Blocked: do not merge with --admin. A pull request merges when every check is green (ADR 0023)."
  fi
  # Prints "<pull request>\t<repository>": the first argument that is not a flag (or a flag's value), and the -R/--repo value.
  parsed="$(printf '%s' "$command" | python3 -c '
import re, shlex, sys
cmd = sys.stdin.read()
m = re.search(r"(^|[;&|(])\s*gh\s+pr\s+merge(\s|$)(.*)", cmd, re.S)
lex = shlex.shlex(m.group(3), posix=True, punctuation_chars=True)
lex.whitespace_split = True
tokens = []
for t in lex:
    if t in (";", "&&", "||", "|", "&"):
        break
    tokens.append(t)
with_value = {"-R", "--repo", "-b", "--body", "-F", "--body-file", "-t", "--subject", "-A", "--author-email", "--match-head-commit"}
pr = repo = ""
i = 0
while i < len(tokens):
    t = tokens[i]
    if t in ("-R", "--repo") and i + 1 < len(tokens):
        repo = tokens[i + 1]
    elif t.startswith("--repo="):
        repo = t.split("=", 1)[1]
    if t in with_value:
        i += 2
        continue
    if not t.startswith("-") and not pr:
        pr = t
    i += 1
print(pr + "\t" + repo)
' 2>/dev/null)" || parsed=""
  pr="${parsed%%$'\t'*}"
  repo="${parsed#*$'\t'}"
  [ -n "$pr" ] || block "Blocked: say which pull request to merge, for example: gh pr merge 290 --merge --delete-branch. The hook checks that pull request's checks (ADR 0023)."
  checks="$(gh pr checks "$pr" ${repo:+-R "$repo"} 2>&1)" && rc=0 || rc=$?
  case "$rc" in
    0) ;;
    8) block "Blocked: checks on pull request $pr are still running. Merge when they finish (ADR 0023)." ;;
    1) block "Blocked: a check on pull request $pr failed (ADR 0023): $(printf '%s' "$checks" | grep -Ev '	(pass|skipping)	' | head -n 5)" ;;
    *) block "Blocked: could not read the checks of pull request $pr (is gh signed in, does the pull request exist, have checks started?): $(printf '%s' "$checks" | head -n 3)" ;;
  esac
fi

if at_command 'gh[[:space:]]' && printf '%s' "$command" | grep -Fq 'no-test-needed'; then
  # Only applying the label is blocked; a comment or PR body that names it is how the assistant asks the owner.
  if printf '%s' "$command" | grep -Eq '(--add-label|--label|[[:space:]]-l)[[:space:]=]+[^;&|]*no-test-needed|/labels'; then
    block "Blocked: only the owner applies the no-test-needed label. Say in the PR why no test is possible and ask the owner."
  fi
fi

if at_command 'git([[:space:]]+-[Cc][[:space:]]+[^[:space:]]+)*[[:space:]]+push([[:space:]]|$)' && command -v gitleaks >/dev/null 2>&1; then
  root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
  if [ -n "$root" ] && [ -f "$root/.gitleaks.toml" ]; then
    range=""
    git rev-parse --verify -q origin/main >/dev/null 2>&1 && range="origin/main..HEAD"
    if ! found="$(cd "$root" && gitleaks detect --config .gitleaks.toml --no-banner --redact -v ${range:+--log-opts="$range"} 2>&1)"; then
      found="$(printf '%s' "$found" | sed 's/\x1b\[[0-9;]*m//g' | grep -E '^(Finding|RuleID|File|Line|Commit):' | head -12)"
      block "Blocked: the secret scan flags these commits, and CI would fail on them. If it is a fake test value, add its exact text to .gitleaks.toml; if it is real, remove it from the history.
$found"
    fi
  fi
fi

branch="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
# A branch created earlier in the same command is the one the commit lands on.
created="$(printf '%s' "$command" | sed -nE 's/.*git[[:space:]]+(checkout[[:space:]]+-b|switch[[:space:]]+-c)[[:space:]]+([^[:space:];&|]+).*/\2/p' | tail -1)"
[ -n "$created" ] && branch="$created"

case "$branch" in
  feat/* | fix/* | refactor/* | chore/* | docs/*)
    if ! printf '%s' "$command" | grep -Eq '\(#[0-9]+\)'; then
      # Every `git commit` in the command, with any -C or -c option before it. An amend that keeps its message is exempt;
      # quoted text (a message mentioning the flags) is removed before the flags are looked for.
      needs_number="$(python3 - "$command" <<'PY'
import re, sys
command = sys.argv[1]
pattern = re.compile(r"(?:^|[;&|(])\s*git((?:\s+-[Cc]\s+\S+)*)\s+commit(?=\s|$)([^;&|]*)", re.M)
for match in pattern.finditer(command):
    args = re.sub(r"\"[^\"]*\"|'[^']*'", "", match.group(2))
    if not ("--amend" in args and "--no-edit" in args):
        print("yes")
        break
PY
)"
      if [ "$needs_number" = "yes" ]; then
        block "Blocked: the commit message needs the backlog issue number, like (#184), in its subject. Create the issue first if there is none (CONTRIBUTING.md step 1)."
      fi
    fi
    ;;
esac

exit 0
