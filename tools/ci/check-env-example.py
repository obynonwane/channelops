#!/usr/bin/env python3
"""Fails when an app reads an environment variable that its .env.example does not list.

Usage: check-env-example.py <app dir>...   (run from the repo root; no dependencies)

Also fails when an example file lists the same entry twice: an entry is a line `NAME=value` or `# NAME=value` with
nothing after the value, so prose such as `#   NODE_ENV=production -> resend` does not count. An env file takes the last
value, so a second entry silently overrides the first.

A variable counts as read when non-test code under <app>/src (and <app>/next.config.*) contains
process.env.NAME, process.env['NAME'], a destructuring `const { NAME } = process.env`, or, in a file
that mentions process.env, an alias read env.NAME / env['NAME'] with an upper-case name. It counts as listed
when .env.example has a line `NAME=...` or a commented `# NAME=...`. Variables the runtime sets itself go in IGNORED.

Not found: names held in an array or built at run time (`process.env[key]`). Those need a manual entry.
"""
import os
import re
import sys
from pathlib import Path

IGNORED = {'NODE_ENV', 'NEXT_RUNTIME', 'NEXT_PHASE', 'CI', 'TZ', 'npm_package_version', 'VITEST'}
READ = re.compile(r"""process\.env(?:\.([A-Za-z_][A-Za-z0-9_]*)|\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\])""")
DESTRUCTURED = re.compile(r'\{([^}]*)\}\s*=\s*process\.env\b')
ALIAS = re.compile(r"""\benv(?:\.([A-Z][A-Z0-9_]*)|\[\s*['"]([A-Z][A-Z0-9_]*)['"]\s*\])""")
TEST_FILE = re.compile(r'\.(test|spec)\.[cm]?[jt]sx?$')
LISTED = re.compile(r'^\s*#?\s*([A-Za-z_][A-Za-z0-9_]*)=', re.MULTILINE)
ENTRY = re.compile(r'^#? ?([A-Za-z_][A-Za-z0-9_]*)=\S*\s*$', re.MULTILINE)
SKIP_DIRS = {'__tests__', 'test', 'tests'}


def source_files(app: Path):
    candidates = [path for path in app.glob('next.config.*') if path.is_file()]
    for root, dirs, files in os.walk(app / 'src'):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        candidates += [Path(root) / name for name in files]
    for path in candidates:
        if path.suffix in {'.ts', '.tsx', '.mjs', '.js'} and not TEST_FILE.search(path.name):
            yield path


def variables_read(app: Path) -> dict[str, str]:
    found: dict[str, str] = {}
    for path in source_files(app):
        text = path.read_text(encoding='utf-8')
        names = [m.group(1) or m.group(2) for m in READ.finditer(text)]
        for block in DESTRUCTURED.findall(text):
            names += [part.split(':')[0].split('=')[0].strip() for part in block.split(',') if part.strip()]
        if 'process.env' in text:
            names += [m.group(1) or m.group(2) for m in ALIAS.finditer(text)]
        for name in names:
            found.setdefault(name, str(path.relative_to(app)))
    return found


def duplicates(app: Path, text: str) -> list[str]:
    counts: dict[str, int] = {}
    for name in ENTRY.findall(text):
        counts[name] = counts.get(name, 0) + 1
    return [f'{app}/.env.example lists {name} {n} times' for name, n in sorted(counts.items()) if n > 1]


def check(app: Path) -> list[str]:
    example = app / '.env.example'
    if not example.exists():
        return [f'{app}: no .env.example']
    text = example.read_text(encoding='utf-8')
    listed = set(LISTED.findall(text))
    missing = [
        f'{app}/.env.example does not list {name} (read in {where})'
        for name, where in sorted(variables_read(app).items())
        if name not in listed and name not in IGNORED
    ]
    return missing + duplicates(app, text)


def main(apps: list[str]) -> int:
    problems = [line for app in apps for line in check(Path(app))]
    for line in problems:
        print(line)
    if problems:
        print(f'\n{len(problems)} problem(s). Add a missing variable to the app\'s .env.example with a short comment; keep one entry per variable.')
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
