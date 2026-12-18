#!/usr/bin/env python3
"""Fails when an app reads an environment variable that its .env.example does not list.

Usage: check-env-example.py <app dir>...   (run from the repo root; no dependencies)

A variable counts as read when non-test code under <app>/src (and <app>/next.config.*) contains
process.env.NAME or process.env['NAME']. It counts as listed when .env.example has a line
`NAME=...` or a commented `# NAME=...`. Variables the runtime sets itself go in IGNORED.
"""
import re
import sys
from pathlib import Path

IGNORED = {'NODE_ENV', 'NEXT_RUNTIME', 'NEXT_PHASE', 'CI', 'PORT', 'HOSTNAME', 'TZ', 'npm_package_version', 'VITEST'}
READ = re.compile(r"""process\.env(?:\.([A-Za-z_][A-Za-z0-9_]*)|\[\s*['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s*\])""")
LISTED = re.compile(r'^\s*#?\s*([A-Za-z_][A-Za-z0-9_]*)=', re.MULTILINE)
SKIP_DIRS = {'__tests__', 'node_modules', '.next', 'dist'}


def source_files(app: Path):
    for path in app.rglob('*'):
        if path.suffix not in {'.ts', '.tsx', '.mjs', '.js'}:
            continue
        parts = set(path.relative_to(app).parts)
        if parts & SKIP_DIRS or path.name.endswith(('.test.ts', '.test.tsx', '.spec.ts')):
            continue
        rel = path.relative_to(app).parts[0]
        if rel in {'src', 'next.config.ts', 'next.config.mjs', 'next.config.js'}:
            yield path


def variables_read(app: Path) -> dict[str, str]:
    found: dict[str, str] = {}
    for path in source_files(app):
        for match in READ.finditer(path.read_text(encoding='utf-8')):
            name = match.group(1) or match.group(2)
            found.setdefault(name, str(path.relative_to(app)))
    return found


def check(app: Path) -> list[str]:
    example = app / '.env.example'
    if not example.exists():
        return [f'{app}: no .env.example']
    listed = set(LISTED.findall(example.read_text(encoding='utf-8')))
    return [
        f'{app}/.env.example does not list {name} (read in {where})'
        for name, where in sorted(variables_read(app).items())
        if name not in listed and name not in IGNORED
    ]


def main(apps: list[str]) -> int:
    problems = [line for app in apps for line in check(Path(app))]
    for line in problems:
        print(line)
    if problems:
        print(f'\n{len(problems)} undocumented variable(s). Add each to the app\'s .env.example with a short comment.')
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
