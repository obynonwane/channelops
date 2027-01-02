import type { Agent } from 'node:https';
import type { WAUrlInfo } from '@whiskeysockets/baileys';
import { BufferJSON, DisconnectReason, initAuthCreds, jidNormalizedUser, proto } from '@whiskeysockets/baileys';
import type { AuthenticationCreds, AuthenticationState, SignalDataTypeMap } from '@whiskeysockets/baileys';
import type { AuthStore } from './auth-state.js';
import { prepareOnSocket, relayPrepared, type MediaSocket } from './baileys-media.js';
import { TimedOut, versionSource, withTimeout, type WaVersion } from './timing.js';
import {
  LinkedSendError,
  type CloseReason,
  type LinkedEvent,
  type LinkedTarget,
  type TargetList,
  type LinkedWhatsAppEngine,
  type LinkState,
  type MediaAudience,
  type MediaFile,
  type OutgoingMedia,
  type OutgoingMessage,
  type PreparedMedia,
  type StartOptions,
  type TargetKind,
} from './engine.js';

/** The part of the library's socket this engine uses, so tests can stand in for it. */
export interface SocketLike extends MediaSocket {
  ev: { on(event: string, handler: (update: never) => void): void };
  user?: { id: string; lid?: string } | undefined;
  sendMessage(
    jid: string,
    content: { text: string; linkPreview?: WAUrlInfo },
    options?: { quoted?: unknown },
  ): Promise<{ key?: { id?: string | null | undefined } } | undefined>;
  sendPresenceUpdate(type: 'composing' | 'paused', jid: string): Promise<void>;
  groupFetchAllParticipating(): Promise<Record<string, GroupInfo>>;
  fetchPrivacySettings(force?: boolean): Promise<unknown>;
  newsletterAdminCapabilities(): Promise<Record<string, string[]>>;
  newsletterMetadata(type: 'jid', key: string): Promise<{ name?: string } | null>;
  requestPairingCode(phoneNumber: string): Promise<string>;
  end(error: Error | undefined): void;
}

type GroupInfo = {
  id: string;
  subject?: string;
  announce?: boolean;
  isCommunity?: boolean;
  isCommunityAnnounce?: boolean;
  participants?: Array<{ id: string; admin?: string | null | undefined }>;
};

export type SocketFactory = (config: {
  auth: AuthenticationState;
  version?: WaVersion;
  agent?: Agent;
  browser: [string, string, string];
}) => Promise<SocketLike>;

export type EngineDeps = {
  authFor: (connectionId: string) => Promise<AuthStore>;
  agentFor?: (connectionId: string) => Promise<Agent | undefined>;
  makeSocket?: SocketFactory;
  latestVersion?: () => Promise<WaVersion | undefined>;
  now?: () => Date;
  sendTimeoutMs?: number;
  health?: { everyMs: number; idleMs: number; probeMs: number };
};

type Running = {
  socket: SocketLike;
  state: LinkState;
  store: AuthStore;
  stopping: boolean;
  codeAsked?: boolean;
  lastActivity: number;
  probing: boolean;
};

const CHANNEL_LOOKUP_MS = 10_000;
const SEND_TIMEOUT_MS = 60_000;
const UPLOAD_TIMEOUT_MS = 5 * 60_000;
const HEALTH_DEFAULTS = { everyMs: 60_000, idleMs: 15 * 60_000, probeMs: 20_000 };

const currentVersion = versionSource(async () => {
  const { fetchLatestWaWebVersion } = await import('@whiskeysockets/baileys');
  return fetchLatestWaWebVersion({});
});

function contentOf(msg: OutgoingMessage): { text: string; linkPreview?: WAUrlInfo } {
  const p = msg.preview;
  if (!p) return { text: msg.text };
  const card: WAUrlInfo = {
    'canonical-url': p.url,
    'matched-text': p.matchedText,
    title: p.title,
    ...(p.description ? { description: p.description } : {}),
    ...(p.image ? { jpegThumbnail: Buffer.from(p.image, 'base64') } : {}),
  };
  return { text: msg.text, linkPreview: card };
}

const parse = (raw: string): unknown => JSON.parse(raw, BufferJSON.reviver);
const serialise = (value: unknown): string => JSON.stringify(value, BufferJSON.replacer);

/** Adapts a number's encrypted store to the library's auth-state shape. */
export async function authStateFrom(
  store: AuthStore,
): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> {
  const stored = await store.getCreds();
  const creds: AuthenticationCreds = stored ? (parse(stored) as AuthenticationCreds) : initAuthCreds();
  const state: AuthenticationState = {
    creds,
    keys: {
      async get<T extends keyof SignalDataTypeMap>(type: T, ids: string[]) {
        const found: { [id: string]: SignalDataTypeMap[T] } = {};
        for (const id of ids) {
          const raw = await store.getKey(type, id);
          if (raw === null) continue;
          const value = parse(raw);
          found[id] = (
            type === 'app-state-sync-key' ? proto.Message.AppStateSyncKeyData.fromObject(value as object) : value
          ) as SignalDataTypeMap[T];
        }
        return found;
      },
      async set(data) {
        for (const [type, entries] of Object.entries(data)) {
          for (const [id, value] of Object.entries(entries ?? {})) {
            await store.setKey(type, id, value === null || value === undefined ? null : serialise(value));
          }
        }
      },
      async clear() {
        await store.clear();
      },
    },
  };
  return { state, saveCreds: () => store.setCreds(serialise(state.creds)) };
}

function closeReason(code: number | undefined): CloseReason {
  if (code === DisconnectReason.loggedOut || code === DisconnectReason.multideviceMismatch) return 'logged_out';
  if (code === DisconnectReason.connectionReplaced) return 'replaced';
  if (code === DisconnectReason.forbidden) return 'refused';
  if (code === DisconnectReason.restartRequired) return 'restart';
  return 'lost';
}

const STATE_AFTER: Record<CloseReason, LinkState> = {
  restart: 'linking',
  lost: 'linking',
  logged_out: 'logged_out',
  replaced: 'needs_relink',
  refused: 'logged_out',
};

function quotedReply(msg: OutgoingMessage): { quoted: unknown } | undefined {
  if (!msg.replyToMessageId) return undefined;
  return {
    quoted: {
      key: { remoteJid: msg.jid, id: msg.replyToMessageId, fromMe: true },
      message: { conversation: '' },
    },
  };
}

function sendError(err: unknown): LinkedSendError {
  const status = (err as { output?: { statusCode?: number } })?.output?.statusCode;
  const text = err instanceof Error ? err.message : String(err);
  if (status === 429 || /rate-overlimit/i.test(text))
    return new LinkedSendError('WhatsApp slowed this number down', 'rate_limit');
  if (status === DisconnectReason.loggedOut) return new LinkedSendError('The phone was logged out', 'logged_out');
  if (status === DisconnectReason.connectionClosed || /closed|not connected/i.test(text))
    return new LinkedSendError('Not connected', 'not_connected');
  return new LinkedSendError(text, 'other');
}

async function defaultSocket(config: Parameters<SocketFactory>[0]): Promise<SocketLike> {
  const { makeWASocket } = await import('@whiskeysockets/baileys');
  return makeWASocket({
    auth: config.auth,
    ...(config.version ? { version: config.version } : {}),
    browser: config.browser,
    ...(config.agent ? { agent: config.agent, fetchAgent: config.agent } : {}),
    printQRInTerminal: false,
    markOnlineOnConnect: false,
    syncFullHistory: false,
    getMessage: async () => undefined,
  }) as unknown as SocketLike;
}

/** The one implementation of the engine interface that talks to WhatsApp, through the Baileys library. */
export class BaileysEngine implements LinkedWhatsAppEngine {
  private readonly running = new Map<string, Running>();
  private readonly handlers: Array<(event: LinkedEvent) => void> = [];

  constructor(private readonly deps: EngineDeps) {}

  onEvent(handler: (event: LinkedEvent) => void): void {
    this.handlers.push(handler);
  }

  state(connectionId: string): LinkState {
    return this.running.get(connectionId)?.state ?? 'needs_relink';
  }

  async start(opts: StartOptions): Promise<void> {
    const { connectionId } = opts;
    await this.stop(connectionId);
    const store = await this.deps.authFor(connectionId);
    await store.resetCache();
    const { state, saveCreds } = await authStateFrom(store);
    const agent = await this.deps.agentFor?.(connectionId);
    const version = await (this.deps.latestVersion ?? currentVersion)();
    const socket = await (this.deps.makeSocket ?? defaultSocket)({
      auth: state,
      ...(version ? { version } : {}),
      ...(agent ? { agent } : {}),
      browser: ['ChannelOps', 'Chrome', '1.0.0'],
    });
    const run: Running = {
      socket,
      state: 'linking',
      store,
      stopping: false,
      lastActivity: this.clock(),
      probing: false,
    };
    this.running.set(connectionId, run);
    const seen = <T>(handle: (u: T) => void) =>
      ((u: T) => {
        run.lastActivity = this.clock();
        handle(u);
      }) as never;
    socket.ev.on(
      'creds.update',
      seen(() => void this.saveOrEnd(connectionId, run, saveCreds)),
    );
    socket.ev.on(
      'connection.update',
      seen((u: ConnectionUpdate) => this.onConnection(connectionId, run, u, opts, state.creds.registered)),
    );
    socket.ev.on(
      'messages.upsert',
      seen((u: MessagesUpsert) => this.onMessages(connectionId, u)),
    );
    socket.ev.on(
      'message-receipt.update',
      seen((u: ReceiptUpdate[]) => this.onReceipts(connectionId, u)),
    );
    this.watch();
  }

  private clock(): number {
    return (this.deps.now ?? (() => new Date()))().getTime();
  }

  private timer: NodeJS.Timeout | undefined;

  private watch(): void {
    if (this.timer) return;
    const { everyMs } = this.deps.health ?? HEALTH_DEFAULTS;
    this.timer = setInterval(() => void this.checkHealth(), everyMs);
    this.timer.unref();
  }

  /**
   * A socket can stay open while WhatsApp stops answering. One that has been silent for the idle time gets a small
   * query; if that is not answered in time the socket is ended, and the supervisor reopens it from the saved keys.
   */
  async checkHealth(): Promise<void> {
    const { idleMs } = this.deps.health ?? HEALTH_DEFAULTS;
    const silent = [...this.running].filter(
      ([, run]) => run.state === 'active' && !run.probing && this.clock() - run.lastActivity >= idleMs,
    );
    await Promise.all(silent.map(([connectionId, run]) => this.probe(connectionId, run)));
  }

  private async probe(connectionId: string, run: Running): Promise<void> {
    run.probing = true;
    try {
      await withTimeout(run.socket.fetchPrivacySettings(true), (this.deps.health ?? HEALTH_DEFAULTS).probeMs);
      run.lastActivity = this.clock();
    } catch (err) {
      console.error(
        `[whatsapp-linked] ${connectionId} stopped answering, reopening it:`,
        err instanceof Error ? err.message : err,
      );
      run.socket.end(undefined);
    } finally {
      run.probing = false;
    }
  }

  async stop(connectionId: string): Promise<void> {
    const run = this.running.get(connectionId);
    if (!run) return;
    run.stopping = true;
    this.running.delete(connectionId);
    run.socket.end(undefined);
  }

  async listTargets(connectionId: string): Promise<TargetList> {
    const run = this.active(connectionId);
    const mine = [run.socket.user?.id, run.socket.user?.lid]
      .filter((j): j is string => Boolean(j))
      .map((j) => jidNormalizedUser(j));
    const groups = await run.socket.groupFetchAllParticipating();
    const channels = await this.listChannels(run.socket);
    const fromGroups: LinkedTarget[] = Object.values(groups).map((g) => ({
      jid: g.id,
      kind: (g.isCommunityAnnounce ? 'community_announcement' : 'group') satisfies TargetKind,
      name: g.subject ?? g.id,
      canPost:
        !g.announce || (g.participants ?? []).some((p) => Boolean(p.admin) && mine.includes(jidNormalizedUser(p.id))),
    }));
    return { targets: [...fromGroups, ...(channels ?? [])], channelsUnavailable: channels === null };
  }

  /** The channels the number owns or administers. Any other channel cannot be posted to, so none is listed. */
  private async listChannels(socket: SocketLike): Promise<LinkedTarget[] | null> {
    try {
      const managed = await withTimeout(socket.newsletterAdminCapabilities(), CHANNEL_LOOKUP_MS);
      return await Promise.all(
        Object.keys(managed).map(async (jid): Promise<LinkedTarget> => {
          const meta = await withTimeout(socket.newsletterMetadata('jid', jid), CHANNEL_LOOKUP_MS).catch(() => null);
          return { jid, kind: 'newsletter', name: meta?.name || 'WhatsApp channel', canPost: true };
        }),
      );
    } catch (err) {
      console.error('[whatsapp-linked] could not list channels:', err instanceof Error ? err.message : err);
      return null;
    }
  }

  async send(connectionId: string, msg: OutgoingMessage): Promise<{ messageId: string }> {
    const run = this.running.get(connectionId);
    if (!run || run.state !== 'active') throw new LinkedSendError('Not connected', 'not_connected');
    try {
      const sent = await withTimeout(
        run.socket.sendMessage(msg.jid, contentOf(msg), quotedReply(msg)),
        this.deps.sendTimeoutMs ?? SEND_TIMEOUT_MS,
      );
      const messageId = sent?.key?.id;
      if (!messageId) throw new LinkedSendError('WhatsApp did not confirm the message', 'other');
      run.lastActivity = this.clock();
      return { messageId };
    } catch (err) {
      throw this.failedSend(run, err);
    }
  }

  /** A send that is never answered ends the socket, so the supervisor reopens it. It may still have gone out, so it is not sent again. */
  private failedSend(run: Running, err: unknown): LinkedSendError {
    if (err instanceof LinkedSendError) return err;
    if (!(err instanceof TimedOut)) return sendError(err);
    run.socket.end(undefined);
    return new LinkedSendError('WhatsApp did not answer in time', 'unconfirmed');
  }

  async prepareMedia(connectionId: string, file: MediaFile, audience: MediaAudience): Promise<PreparedMedia> {
    const run = this.active(connectionId);
    try {
      return await withTimeout(prepareOnSocket(run.socket, file, audience), UPLOAD_TIMEOUT_MS);
    } catch (err) {
      throw this.failedSend(run, err);
    }
  }

  async sendPrepared(connectionId: string, msg: OutgoingMedia): Promise<{ messageId: string }> {
    const run = this.active(connectionId);
    try {
      const messageId = await withTimeout(relayPrepared(run.socket, msg), this.deps.sendTimeoutMs ?? SEND_TIMEOUT_MS);
      if (!messageId) throw new LinkedSendError('WhatsApp did not confirm the message', 'other');
      run.lastActivity = this.clock();
      return { messageId };
    } catch (err) {
      throw this.failedSend(run, err);
    }
  }

  async showTyping(connectionId: string, jid: string, ms: number): Promise<void> {
    const run = this.active(connectionId);
    await run.socket.sendPresenceUpdate('composing', jid);
    await new Promise((resolve) => setTimeout(resolve, ms));
    await run.socket.sendPresenceUpdate('paused', jid);
  }

  /** A credentials write that fails is logged and the socket is ended, so the supervisor reconnects from what was last saved. */
  private async saveOrEnd(connectionId: string, run: Running, save: () => Promise<void>): Promise<void> {
    try {
      await save();
    } catch (err) {
      console.error(
        `[whatsapp-linked] could not save the credentials of ${connectionId}:`,
        err instanceof Error ? err.message : err,
      );
      run.socket.end(undefined);
    }
  }

  private active(connectionId: string): Running {
    const run = this.running.get(connectionId);
    if (!run || run.state !== 'active') throw new LinkedSendError('Not connected', 'not_connected');
    return run;
  }

  private emit(event: LinkedEvent): void {
    for (const handler of this.handlers) handler(event);
  }

  private setState(connectionId: string, run: Running, state: LinkState): void {
    if (run.state === state) return;
    run.state = state;
    this.emit({ type: 'state', connectionId, state });
  }

  private onConnection(
    connectionId: string,
    run: Running,
    u: ConnectionUpdate,
    opts: StartOptions,
    registered: boolean,
  ): void {
    if (run.stopping) return;
    if (u.qr) this.onQr(connectionId, run, u.qr, { opts, registered });
    if (u.connection === 'open') this.setState(connectionId, run, 'active');
    if (u.connection === 'close') this.onClose(connectionId, run, u.lastDisconnect?.error?.output?.statusCode);
  }

  private onQr(
    connectionId: string,
    run: Running,
    qr: string,
    link: { opts: StartOptions; registered: boolean },
  ): void {
    const { opts, registered } = link;
    if (opts.method === 'code' && opts.phoneNumber && !registered) {
      if (run.codeAsked) return;
      run.codeAsked = true;
      void this.askForCode(connectionId, run, opts.phoneNumber);
    } else this.emit({ type: 'qr', connectionId, qr });
  }

  private onClose(connectionId: string, run: Running, code: number | undefined): void {
    const reason = closeReason(code);
    if (reason === 'lost')
      console.error(`[whatsapp-linked] ${connectionId} lost its connection (code ${code ?? 'none'})`);
    this.running.delete(connectionId);
    this.setState(connectionId, run, STATE_AFTER[reason]);
    if (reason === 'logged_out') {
      this.emit({ type: 'logout', connectionId, at: (this.deps.now ?? (() => new Date()))().toISOString() });
    }
    this.emit({ type: 'closed', connectionId, reason });
  }

  private async askForCode(connectionId: string, run: Running, phoneNumber: string): Promise<void> {
    try {
      const code = await run.socket.requestPairingCode(phoneNumber.replace(/\D/g, ''));
      this.emit({ type: 'pairing_code', connectionId, code });
    } catch {
      run.codeAsked = false;
      run.socket.end(undefined);
    }
  }

  private onMessages(connectionId: string, u: MessagesUpsert): void {
    if (u.type !== 'notify' || !this.running.has(connectionId)) return;
    for (const m of u.messages) {
      if (m.key.fromMe || !m.key.remoteJid || !m.key.id) continue;
      this.emit({
        type: 'message',
        connectionId,
        jid: m.key.remoteJid,
        messageId: m.key.id,
        at: stamp(m.messageTimestamp, this.deps.now),
      });
    }
  }

  private onReceipts(connectionId: string, updates: ReceiptUpdate[]): void {
    if (!this.running.has(connectionId)) return;
    for (const u of updates) {
      if (!u.key.remoteJid || !u.key.id) continue;
      this.emit({
        type: 'receipt',
        connectionId,
        jid: u.key.remoteJid,
        messageId: u.key.id,
        at: (this.deps.now ?? (() => new Date()))().toISOString(),
      });
    }
  }
}

type ConnectionUpdate = {
  connection?: 'open' | 'connecting' | 'close';
  qr?: string;
  lastDisconnect?: { error?: { output?: { statusCode?: number } } };
};
type MessageKey = { remoteJid?: string | null; id?: string | null; fromMe?: boolean | null };
type MessagesUpsert = {
  type: string;
  messages: Array<{ key: MessageKey; messageTimestamp?: number | { toNumber(): number } | null }>;
};
type ReceiptUpdate = { key: MessageKey };

function stamp(ts: number | { toNumber(): number } | null | undefined, now: (() => Date) | undefined): string {
  const seconds = typeof ts === 'number' ? ts : ts?.toNumber();
  return (seconds ? new Date(seconds * 1000) : (now ?? (() => new Date()))()).toISOString();
}
