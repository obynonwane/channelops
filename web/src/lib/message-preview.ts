export const CHAR_LIMITS: Record<string, number | null> = {
  sms: 160,
  whatsapp: 1024,
  discord: 2000,
  slack: 3000,
  telegram: null,
  email: null,
};

export const PREVIEW_CHAR_LIMITS: Record<string, number> = {
  slack: 3000,
  discord: 2000,
  whatsapp: 1024,
  sms: 160,
};

export function getPlatformWarnings(text: string): string[] {
  const w: string[] = [];
  if (/__[^_]+__/.test(text) || /<u>/.test(text)) w.push('Underline renders as bold on Slack and WhatsApp.');
  if (/\[[^\]]+\]\([^)]+\)/.test(text)) w.push('Linked text appears as plain URLs on WhatsApp.');
  if (/^[-*] /m.test(text)) w.push('Bullet lists appear as dashes on Telegram and WhatsApp.');
  return w;
}

export function renderMarkdownPreview(md: string): string {
  // Pull out fenced code blocks first to protect them from other transforms
  const blocks: string[] = [];
  let s = md.replace(/```(\w*)\n?([\s\S]*?)```/g, (_m, lang: string, code: string) => {
    const esc = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const label = lang
      ? `<span style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:rgba(0,0,0,0.4);margin-bottom:6px;display:block">${lang}</span>`
      : '';
    blocks.push(
      `<pre style="background:rgba(0,0,0,0.05);border:1px solid rgba(0,0,0,0.08);border-radius:7px;padding:12px 14px;font-family:monospace;font-size:12px;line-height:1.6;overflow-x:auto;margin:8px 0;white-space:pre">${label}${esc}</pre>`,
    );
    return `\x00BLOCK${blocks.length - 1}\x00`;
  });

  s = s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    // Blockquotes (must come before inline transforms)
    .replace(
      /^&gt; (.+)$/gm,
      '<div style="border-left:3px solid var(--color-brand);padding:4px 12px;color:rgba(0,0,0,0.55);font-style:italic;margin:4px 0">$1</div>',
    )
    // Headings
    .replace(/^### (.+)$/gm, '<strong style="font-size:1em">$1</strong>')
    .replace(/^## (.+)$/gm, '<strong style="font-size:1.1em">$1</strong>')
    .replace(/^# (.+)$/gm, '<strong style="font-size:1.2em">$1</strong>')
    // Bold + italic (order matters)
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    // Strikethrough
    .replace(/~~(.+?)~~/g, '<span style="text-decoration:line-through;opacity:0.6">$1</span>')
    // Inline code (single backtick, not touching triple-backtick placeholders)
    .replace(
      /`([^`]+)`/g,
      '<code style="background:rgba(0,0,0,0.06);padding:1px 5px;border-radius:3px;font-size:0.88em;font-family:monospace">$1</code>',
    )
    // Links
    .replace(
      /\[([^\]]+)\]\(([^)]+)\)/g,
      '<a href="#" style="color:var(--color-brand);text-decoration:underline">$1</a>',
    )
    // Bullet lists
    .replace(/^[-*] (.+)$/gm, '<div style="padding-left:4px">&bull;&nbsp;$1</div>')
    // Numbered lists
    .replace(/^\d+\. (.+)$/gm, '<div style="padding-left:4px">$1</div>')
    // Paragraphs
    .replace(/\n\n/g, '<br><br>')
    .replace(/\n/g, '<br>');

  // Restore code blocks
  return s.replace(/\x00BLOCK(\d+)\x00/g, (_m, i: string) => blocks[parseInt(i)] ?? '');
}
