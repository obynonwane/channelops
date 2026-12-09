import type { ReactNode } from 'react';

const INLINE =
  /(\*\*[^*\n]+\*\*|(?<![\w*])\*[^*\s](?:[^*\n]*[^*\s])?\*(?![\w*])|(?<!\w)_[^_\s](?:[^_\n]*[^_\s])?_(?!\w)|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\))/g;
const LINK = /^\[([^\]]+)\]\(([^)\s]+)\)$/;
const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

function safeHref(href: string): string | null {
  try {
    return SAFE_PROTOCOLS.has(new URL(href).protocol) ? href : null;
  } catch {
    return null;
  }
}

type Renderer = (part: string, key: string) => ReactNode;

const bold: Renderer = (p, k) => (/^\*\*[^*\n]+\*\*$/.test(p) ? <strong key={k}>{p.slice(2, -2)}</strong> : null);
const emphasis: Renderer = (p, k) => (/^(\*[^*\n]+\*|_[^_\n]+_)$/.test(p) ? <em key={k}>{p.slice(1, -1)}</em> : null);
const code: Renderer = (p, k) => (/^`[^`\n]+`$/.test(p) ? <code key={k}>{p.slice(1, -1)}</code> : null);
const link: Renderer = (p, k) => {
  const m = LINK.exec(p);
  const href = m ? safeHref(m[2]!) : null;
  if (!m || !href) return null;
  return (
    <a key={k} href={href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-brand)' }}>
      {m[1]}
    </a>
  );
};
const RENDERERS = [bold, emphasis, code, link];

function inline(text: string, keyPrefix = ''): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (i % 2 === 0) return part;
    for (const render of RENDERERS) {
      const node = render(part, `${keyPrefix}${i}`);
      if (node) return node;
    }
    return part;
  });
}

function lines(text: string): ReactNode[] {
  return text
    .split('\n')
    .flatMap((line, i) => (i === 0 ? inline(line, 'l0-') : [<br key={`br${i}`} />, ...inline(line, `l${i}-`)]));
}

type Block = { kind: 'p' | 'ul' | 'ol'; items: string[] };

function classify(line: string): { kind: Block['kind']; text: string } {
  const bullet = /^[-*] (.*)$/.exec(line);
  if (bullet) return { kind: 'ul', text: bullet[1]! };
  const number = /^\d+\. (.*)$/.exec(line);
  if (number) return { kind: 'ol', text: number[1]! };
  return { kind: 'p', text: line };
}

function blocks(source: string): Block[] {
  const out: Block[] = [];
  let current = null as Block | null;
  for (const raw of source.split('\n')) {
    const line = raw.trimEnd();
    if (line === '') {
      current = null;
      continue;
    }
    const { kind, text } = classify(line);
    if (current?.kind === kind) {
      current.items.push(text);
    } else {
      current = { kind, items: [text] };
      out.push(current);
    }
  }
  return out;
}

/** The message with its formatting. Anything that looks like HTML is shown as text. */
export default function Markdown({ source }: { source: string }) {
  return (
    <div style={{ color: 'var(--color-text)', fontSize: 14, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
      {blocks(source).map((b, i) => {
        if (b.kind === 'p') {
          return (
            <p key={i} style={{ margin: '0 0 8px' }}>
              {lines(b.items.join('\n'))}
            </p>
          );
        }
        const List = b.kind;
        return (
          <List key={i} style={{ margin: '0 0 8px', paddingLeft: 22, listStyle: b.kind === 'ul' ? 'disc' : 'decimal' }}>
            {b.items.map((item, j) => (
              <li key={j}>{inline(item)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
