export type ConversationType = 'question' | 'incident' | 'status' | 'ack' | 'noise';
export type ConversationStatus = 'open' | 'resolved' | 'snoozed' | 'ignored';

export type Conversation = {
  id: string;
  orgId: string;
  channelId: string;
  channelName: string;
  platform: string;
  partnerName: string;
  subject: string;
  type: ConversationType | null;
  status: ConversationStatus;
  priority: 'urgent' | 'normal' | 'low';
  assigneeId: string | null;
  messageCount: number;
  lastMessageAt: string;
  createdAt: string;
  confidence: number | null;
};

const TYPES: readonly string[] = ['question', 'incident', 'status', 'ack', 'noise'];
const SUBJECT_LENGTH = 140;

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function conversationType(value: unknown): ConversationType | null {
  return typeof value === 'string' && TYPES.includes(value) ? (value as ConversationType) : null;
}

function conversationStatus(value: unknown): ConversationStatus {
  if (value === 'resolved' || value === 'snoozed' || value === 'ignored') return value;
  return 'open';
}

function priority(value: unknown): Conversation['priority'] {
  return value === 'urgent' || value === 'low' ? value : 'normal';
}

function subjectOf(body: string | undefined): string {
  const first = (body ?? '').split('\n').find((line) => line.trim() !== '') ?? '';
  return first.length > SUBJECT_LENGTH ? `${first.slice(0, SUBJECT_LENGTH).trimEnd()}…` : first.trim();
}

const NO_ROW: Conversation = {
  id: '',
  orgId: '',
  channelId: '',
  channelName: '',
  platform: '',
  partnerName: 'Unknown sender',
  subject: '',
  type: null,
  status: 'open',
  priority: 'normal',
  assigneeId: null,
  messageCount: 1,
  lastMessageAt: new Date(0).toISOString(),
  createdAt: new Date(0).toISOString(),
  confidence: null,
};

const TEXT_FIELDS: [keyof Conversation, string][] = [
  ['id', 'id'],
  ['orgId', 'orgId'],
  ['channelId', 'channelId'],
  ['channelName', 'channelName'],
  ['platform', 'channelPlatform'],
  ['partnerName', 'senderName'],
];

function textFields(raw: Record<string, unknown>): Partial<Conversation> {
  const out: Record<string, string> = {};
  for (const [field, key] of TEXT_FIELDS) {
    const value = text(raw[key]);
    if (value !== undefined) out[field] = value;
  }
  return out;
}

function stateFields(raw: Record<string, unknown>): Partial<Conversation> {
  const out: Partial<Conversation> = {};
  if ('status' in raw) out.status = conversationStatus(raw['status']);
  if ('priority' in raw) out.priority = priority(raw['priority']);
  if ('classification' in raw) out.type = conversationType(raw['classification']);
  if ('assigneeId' in raw) out.assigneeId = text(raw['assigneeId']) ?? null;
  if ('confidence' in raw) out.confidence = typeof raw['confidence'] === 'number' ? raw['confidence'] : null;
  return out;
}

function messageFields(raw: Record<string, unknown>): Partial<Conversation> {
  const out: Partial<Conversation> = {};
  const body = text(raw['body']);
  if (body !== undefined) out.subject = subjectOf(body);
  const receivedAt = text(raw['receivedAt']);
  if (receivedAt !== undefined) {
    out.lastMessageAt = receivedAt;
    out.createdAt = receivedAt;
  }
  return out;
}

/**
 * Reads a row of `GET /api/conversations` (a partner's message: `senderName`, `body`, `classification`, `receivedAt`,
 * `channelPlatform`, status `pending` until someone resolves it). Fields the row lacks, as in the answer to a change,
 * come from `base`.
 */
export function toConversation(raw: Record<string, unknown>, base: Conversation = NO_ROW): Conversation {
  return { ...base, ...textFields(raw), ...stateFields(raw), ...messageFields(raw) };
}

/** The partner's message as the one-message thread the conversation page shows. */
export function threadOf(raw: Record<string, unknown>): Record<string, unknown>[] {
  const body = text(raw['body']);
  if (body === undefined) return [];
  return [
    {
      id: text(raw['id']),
      role: 'partner',
      body,
      senderName: text(raw['senderName']) ?? 'Partner',
      sentAt: text(raw['receivedAt']),
    },
  ];
}
