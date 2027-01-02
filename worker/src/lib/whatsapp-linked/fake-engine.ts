import {
  LinkedSendError,
  type LinkedEvent,
  type LinkedTarget,
  type TargetList,
  type LinkedWhatsAppEngine,
  type MediaAudience,
  type MediaFile,
  type OutgoingMedia,
  type PreparedMedia,
  type LinkState,
  type OutgoingMessage,
  type StartOptions,
} from './engine.js';

export type SentRecord = { connectionId: string; msg: OutgoingMessage; messageId: string };

/** An in-memory engine for tests. It never touches WhatsApp. */
export class FakeEngine implements LinkedWhatsAppEngine {
  readonly sent: SentRecord[] = [];
  readonly started: StartOptions[] = [];
  readonly typing: Array<{ connectionId: string; jid: string; ms: number }> = [];
  readonly prepared: Array<{ connectionId: string; file: MediaFile; audience: MediaAudience }> = [];
  readonly sentMedia: Array<{ connectionId: string; msg: OutgoingMedia; messageId: string }> = [];
  failMediaSendAt: number | null = null;
  targets: LinkedTarget[] = [];
  failNextSendWith: LinkedSendError | null = null;
  private states = new Map<string, LinkState>();
  private handlers: Array<(event: LinkedEvent) => void> = [];

  async start(opts: StartOptions): Promise<void> {
    this.started.push(opts);
    this.setState(opts.connectionId, 'linking');
  }

  async stop(connectionId: string): Promise<void> {
    this.states.delete(connectionId);
  }

  state(connectionId: string): LinkState {
    return this.states.get(connectionId) ?? 'needs_relink';
  }

  channelsUnavailable = false;

  async listTargets(): Promise<TargetList> {
    return { targets: this.targets, channelsUnavailable: this.channelsUnavailable };
  }

  async send(connectionId: string, msg: OutgoingMessage): Promise<{ messageId: string }> {
    if (this.failNextSendWith) {
      const err = this.failNextSendWith;
      this.failNextSendWith = null;
      throw err;
    }
    if (this.state(connectionId) !== 'active') throw new LinkedSendError('Not connected', 'not_connected');
    const messageId = `fake-${this.sent.length + 1}`;
    this.sent.push({ connectionId, msg, messageId });
    return { messageId };
  }

  async prepareMedia(connectionId: string, file: MediaFile, audience: MediaAudience): Promise<PreparedMedia> {
    this.prepared.push({ connectionId, file, audience });
    return `prepared-${this.prepared.length}:${file.name}:${audience}`;
  }

  async sendPrepared(connectionId: string, msg: OutgoingMedia): Promise<{ messageId: string }> {
    if (this.failMediaSendAt === this.sentMedia.length) {
      this.failMediaSendAt = null;
      throw new LinkedSendError('Upload failed', 'other');
    }
    if (this.state(connectionId) !== 'active') throw new LinkedSendError('Not connected', 'not_connected');
    const messageId = `fake-media-${this.sentMedia.length + 1}`;
    this.sentMedia.push({ connectionId, msg, messageId });
    return { messageId };
  }

  async showTyping(connectionId: string, jid: string, ms: number): Promise<void> {
    this.typing.push({ connectionId, jid, ms });
  }

  onEvent(handler: (event: LinkedEvent) => void): void {
    this.handlers.push(handler);
  }

  setState(connectionId: string, state: LinkState): void {
    this.states.set(connectionId, state);
    this.emit({ type: 'state', connectionId, state });
  }

  emit(event: LinkedEvent): void {
    for (const handler of this.handlers) handler(event);
  }
}
