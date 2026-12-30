#!/usr/bin/env python3
"""Rewrite markdown pipe tables with long rows as wrapped grid tables.

Usage: python3 tools/docs/grid-tables.py [--check] [--rewrap] [--all] files...
--all converts every pipe table, short ones too, so the columns line up in raw text.
--rewrap first re-renders grid tables that are wider than MAXW. A word longer than its column is split.
A table is rewritten only when some row is longer than MAXW characters. --check only counts them.
Used on docs/work/ and deploy/ (read as raw text); SAAS_PRD.md and docs/adr/ stay pipe tables.
"""
import re
import sys
import textwrap

FENCE = re.compile(r'^\s*(?:\d+[.)]\s+|[-*+]\s+)?(```|~~~)')
MAXW = 120
MIN_COL = 14
ALL = '--all' in sys.argv


def split_row(line):
    line = line.strip()
    if line.startswith('|'):
        line = line[1:]
    if line.endswith('|') and not line.endswith('\\|'):
        line = line[:-1]
    cells, cur, in_code, i = [], '', False, 0
    while i < len(line):
        ch = line[i]
        if ch == '\\' and i + 1 < len(line) and line[i + 1] == '|':
            cur += '|'
            i += 2
            continue
        if ch == '`':
            in_code = not in_code
        if ch == '|' and not in_code:
            cells.append(cur.strip())
            cur = ''
        else:
            cur += ch
        i += 1
    cells.append(cur.strip())
    return cells


def is_sep(cells):
    return all(re.fullmatch(r':?-{1,}:?', c.replace(' ', '')) for c in cells) and len(cells) > 0


def words(cell):
    """Split a cell into lines on <br>, then into words that keep code spans whole."""
    out = []
    for part in re.split(r'\s*<br\s*/?>\s*', cell):
        toks = re.findall(r'`[^`]*`\S*|\S+', part)
        out.append(toks)
    return out


SAFE_BREAKS = ',./=]&:;'


def hard_split(tok, width):
    """Cut a word longer than the column, after a safe character (, . / = ] & : ;) when one is near the end."""
    out = []
    while len(tok) > width:
        cut = max((k + 1 for k, ch in enumerate(tok[:width]) if ch in SAFE_BREAKS), default=0)
        if cut < width // 2:
            cut = width
        out.append(tok[:cut])
        tok = tok[cut:]
    return out + [tok] if tok else out or ['']


def wrap(cell, width):
    lines = []
    for toks in words(cell):
        cur = ''
        pieces = []
        for t in toks:
            if len(t) <= width:
                pieces.append(t)
                continue
            for part in t.split(' '):
                pieces.extend(hard_split(part, width) if len(part) > width else [part])
        for t in pieces:
            if not cur:
                cur = t
            elif len(cur) + 1 + len(t) <= width:
                cur += ' ' + t
            else:
                lines.append(cur)
                cur = t
        lines.append(cur)
    return lines or ['']


def widths_for(rows, ncols):
    longest_word = [1] * ncols
    natural = [1] * ncols
    for r in rows:
        for c, cell in enumerate(r):
            toks = [t for ts in words(cell) for t in ts]
            if toks:
                longest_word[c] = max(longest_word[c], max(len(t) for t in toks))
            natural[c] = max(natural[c], max((len(' '.join(ts)) for ts in words(cell)), default=0))
    budget = MAXW - (3 * ncols + 1)
    if sum(natural) <= budget:
        return natural
    w = [max(min(n, MIN_COL), min(lw, 50)) for n, lw in zip(natural, longest_word)]
    floor = [min(lw, 50) for lw in longest_word]
    while sum(w) > budget and any(w[k] > floor[k] for k in range(ncols)):
        i = max((k for k in range(ncols) if w[k] > floor[k]), key=lambda k: w[k])
        w[i] -= 1
    while sum(w) > budget and max(w) > MIN_COL // 2:
        i = max(range(ncols), key=lambda k: w[k])
        w[i] -= 1
    free = budget - sum(w)
    while free > 0:
        want = [i for i in range(ncols) if w[i] < natural[i]]
        if not want:
            break
        i = max(want, key=lambda k: natural[k] - w[k])
        w[i] += 1
        free -= 1
    return w


def render(rows, header_rows=1):
    ncols = max(len(r) for r in rows)
    rows = [r + [''] * (ncols - len(r)) for r in rows]
    w = widths_for(rows, ncols)
    def rule(ch):
        return '+' + '+'.join(ch * (x + 2) for x in w) + '+'

    out = [rule('-')]
    for ri, r in enumerate(rows):
        wrapped = [wrap(cell, w[c]) for c, cell in enumerate(r)]
        height = max(len(x) for x in wrapped)
        for k in range(height):
            parts = []
            for c in range(ncols):
                t = wrapped[c][k] if k < len(wrapped[c]) else ''
                parts.append(' ' + t.ljust(w[c]) + ' ')
            out.append('|' + '|'.join(parts) + '|')
        out.append(rule('=' if ri < header_rows else '-'))
    return out


def unwrap_grid(block):
    """Turn one grid table (lines starting with + or |) back into pipe-table lines, one row per line."""
    cols = [m.start() for m in re.finditer(r'\+', block[0])]
    rows, cur, header_end = [], None, 1
    for x in block:
        if x.startswith('+'):
            if cur is not None:
                rows.append(cur)
                cur = None
            if '=' in x and header_end == 1:
                header_end = len(rows)
        else:
            cells = [x[cols[c] + 1:cols[c + 1]].strip() for c in range(len(cols) - 1)]
            if cur is None:
                cur = cells
            else:
                cur = [(a + ('' if (' ' not in a and len(a) >= (cols[i + 1] - cols[i] - 2) // 2 and b and ' ' not in b.split(' ')[0] and a.split(' ')[-1] == a) else ' ') + b).strip() for i, (a, b) in enumerate(zip(cur, cells))]
    if cur is not None:
        rows.append(cur)
    row = lambda r: '| ' + ' | '.join(c.replace('|', '\\|') for c in r) + ' |'
    return [row(rows[0]), '| ' + ' | '.join('---' for _ in rows[0]) + ' |'] + [row(r) for r in rows[1:]]


def rewrap(text):
    """Re-render grid tables wider than MAXW (one pass: unwrap to pipe lines, then convert)."""
    lines, out, i, n = text.split('\n'), [], 0, 0
    while i < len(lines):
        if lines[i].startswith('+-'):
            j = i
            while j < len(lines) and (lines[j].startswith('+') or lines[j].startswith('|')):
                j += 1
            block = lines[i:j]
            if max(len(b) for b in block) > MAXW:
                out.extend(unwrap_grid(block))
                n += 1
            else:
                out.extend(block)
            i = j
        else:
            out.append(lines[i])
            i += 1
    return '\n'.join(out), n


def convert(text):
    lines = text.split('\n')
    out, i, fence, changed = [], 0, False, 0
    while i < len(lines):
        ln = lines[i]
        if FENCE.match(ln):
            fence = not fence
        if fence or not ln.startswith('|'):
            out.append(ln)
            i += 1
            continue
        j = i
        while j < len(lines) and lines[j].startswith('|'):
            j += 1
        block = lines[i:j]
        if len(block) >= 2 and is_sep(split_row(block[1])) and (ALL or max(len(b) for b in block) > MAXW):
            rows = [split_row(block[0])] + [split_row(b) for b in block[2:]]
            out.extend(render(rows))
            changed += 1
        else:
            out.extend(block)
        i = j
    return '\n'.join(out), changed


if __name__ == '__main__':
    check = '--check' in sys.argv
    total = 0
    for path in [a for a in sys.argv[1:] if not a.startswith('--')]:
        src = open(path, encoding='utf-8').read()
        if '--rewrap' in sys.argv:
            src, _ = rewrap(src)
        new, n = convert(src)
        total += n
        if n and not check:
            open(path, 'w', encoding='utf-8').write(new)
        if n:
            print(f'{n:3d} {path}')
    print('tables:', total)
    if check:
        wide = 0
        for path in [a for a in sys.argv[1:] if not a.startswith('--')]:
            for ln in open(path, encoding='utf-8').read().split('\n'):
                if ln.startswith('+-') and len(ln) > MAXW:
                    wide += 1
                    print(f'wide grid table in {path}')
                    break
        total += wide
        print('wide grid tables:', wide)
        sys.exit(1 if total else 0)
