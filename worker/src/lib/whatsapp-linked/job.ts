export const LINKED_HOLD_NOTE = 'Waiting to send from the linked WhatsApp number';

export type LinkedSendJob = {
  announcementId: string;
  channelId: string;
  env: string;
  text: string;
  manual?: boolean;
  urgent?: boolean;
  replyToMessageId?: string;
  round?: number;
};
