import type { Announcement, Conversation } from './api';

export type NeedsYouItem = {
  kind: 'approval' | 'reply';
  id: string;
  title: string;
  detail: string;
  href: string;
  urgent: boolean;
  at: string;
};

const byTime = (a: string, b: string) => new Date(a).getTime() - new Date(b).getTime();

export function pickNeedsYou(announcements: Announcement[], conversations: Conversation[]): NeedsYouItem[] {
  const approvals: NeedsYouItem[] = announcements
    .filter((a) => a.status === 'pending_approval')
    .sort((a, b) => byTime(a.createdAt, b.createdAt))
    .map((a) => ({
      kind: 'approval',
      id: a.id,
      title: a.title,
      detail: 'Waiting for your approval',
      href: `/announcements/${a.id}`,
      urgent: false,
      at: a.createdAt,
    }));

  const replies: NeedsYouItem[] = conversations
    .filter((c) => c.status === 'open')
    .sort((a, b) => {
      if ((a.priority === 'urgent') !== (b.priority === 'urgent')) return a.priority === 'urgent' ? -1 : 1;
      return byTime(b.lastMessageAt, a.lastMessageAt);
    })
    .map((c) => ({
      kind: 'reply',
      id: c.id,
      title: c.subject,
      detail: c.partnerName,
      href: `/conversations/${c.id}`,
      urgent: c.priority === 'urgent',
      at: c.lastMessageAt,
    }));

  return [...approvals, ...replies];
}
