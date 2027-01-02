export type LinkState = 'linking' | 'active' | 'needs_relink' | 'logged_out' | 'paused';

export type TargetKind = 'group' | 'community_announcement' | 'newsletter';

export type LinkedTarget = { jid: string; kind: TargetKind; name: string; canPost: boolean };

/** `channelsUnavailable` is true when WhatsApp did not answer for channels, so only groups are listed. */
export type TargetList = { targets: LinkedTarget[]; channelsUnavailable: boolean };

export type LinkedEvent =
  | { type: 'state'; connectionId: string; state: LinkState }
  | { type: 'message'; connectionId: string; jid: string; messageId: string; at: string }
  | { type: 'receipt'; connectionId: string; jid: string; messageId: string; at: string }
  | { type: 'logout'; connectionId: string; at: string }
  | { type: 'qr'; connectionId: string; qr: string }
  | { type: 'pairing_code'; connectionId: string; code: string }
  | { type: 'closed'; connectionId: string; reason: CloseReason };

/** Why a connection ended: `restart` and `lost` can be opened again, the others need the person to act. */
export type CloseReason = 'restart' | 'lost' | 'logged_out' | 'replaced' | 'refused';

export type StartOptions = { connectionId: string; method: 'qr' | 'code'; phoneNumber?: string };

export type OutgoingMessage = { jid: string; text: string; replyToMessageId?: string };

/** The only way the rest of the product talks to WhatsApp. One implementation uses the library; tests use a fake. */
export interface LinkedWhatsAppEngine {
  start(opts: StartOptions): Promise<void>;
  stop(connectionId: string): Promise<void>;
  state(connectionId: string): LinkState;
  listTargets(connectionId: string): Promise<TargetList>;
  send(connectionId: string, msg: OutgoingMessage): Promise<{ messageId: string }>;
  /** Shows "typing…" in a chat for a moment before a message, as a person would. */
  showTyping(connectionId: string, jid: string, ms: number): Promise<void>;
  onEvent(handler: (event: LinkedEvent) => void): void;
}

/** `unconfirmed`: WhatsApp did not answer, so the message may or may not have gone out and must not be sent again on its own. */
export class LinkedSendError extends Error {
  constructor(
    message: string,
    readonly kind: 'rate_limit' | 'logged_out' | 'not_connected' | 'unconfirmed' | 'other',
  ) {
    super(message);
    this.name = 'LinkedSendError';
  }
}
