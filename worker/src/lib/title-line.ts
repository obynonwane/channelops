import { safeTitle } from '../senders/slack.js';

const BOLD = new Set(['rocketchat', 'google-chat', 'google_chat', 'teams']);

/** The text of a message with its title above it, in the form the platform's sender gives it. */
export function withTitle(platform: string, title: string, body: string): string {
  if (!title) return body;
  if (platform === 'slack') return `*${safeTitle(title)}*\n\n${body}`;
  if (platform === 'mattermost') return `#### ${title}\n\n${body}`;
  if (BOLD.has(platform)) return `**${title}**\n\n${body}`;
  return body;
}
