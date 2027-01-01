const BOLD = new Set(['rocketchat', 'teams']);
const SINGLE_STAR = new Set(['google-chat', 'google_chat']);

export const safeTitle = (title: string) =>
  title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const plain = (title: string) => title.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim();

/** The text of a message with its title above it, in the form the platform's sender gives it. */
export function withTitle(platform: string, title: string, body: string): string {
  const clean = plain(title);
  if (!clean) return body;
  if (platform === 'slack') return `*${safeTitle(title)}*\n\n${body}`;
  if (platform === 'mattermost') return `#### ${clean}\n\n${body}`;
  if (BOLD.has(platform)) return `**${clean}**\n\n${body}`;
  if (SINGLE_STAR.has(platform)) return `*${clean}*\n\n${body}`;
  if (platform === 'teams-text') return `${clean}\n\n${body}`;
  return body;
}
