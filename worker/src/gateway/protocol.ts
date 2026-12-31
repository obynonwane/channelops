/** One Discord Gateway connection (one shard of one bot). The socket is passed in, so tests use a fake. */

export const INTENTS = (1 << 0) | (1 << 9) | (1 << 10) | (1 << 15);

export type SocketLike = {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code: number }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
};

export type GatewayState = 'connecting' | 'live' | 'reconnecting' | 'stopped';
export type StopReason = 'bad-token' | 'needs-intent' | 'refused';

export type GatewayOptions = {
  token: string;
  url: string;
  shard: [number, number];
  makeSocket: (url: string) => SocketLike;
  onDispatch: (event: string, data: unknown) => void;
  onState: (state: GatewayState, reason?: StopReason) => void;
  random?: () => number;
};

type Frame = { op: number; d?: unknown; s?: number | null; t?: string | null };

const MAX_WAIT_MS = 60_000;
const CLOSE_BAD_TOKEN = 4004;
const CLOSE_NEEDS_INTENT = [4013, 4014];
const CLOSE_REFUSED = [4010, 4011, 4012];
const CLOSE_NEW_SESSION = [4007, 4009];
const OWN_CLOSE = 4000;

/** Close codes retrying cannot fix: the bot is stopped and the reason kept. */
export function stopReasonFor(code: number): StopReason | null {
  if (code === CLOSE_BAD_TOKEN) return 'bad-token';
  if (CLOSE_NEEDS_INTENT.includes(code)) return 'needs-intent';
  if (CLOSE_REFUSED.includes(code)) return 'refused';
  return null;
}

/** Waits 1 s, 2 s, 4 s... up to a minute, spread by up to half so many shards do not reconnect together. */
export function backoffMs(attempt: number, random: () => number): number {
  return Math.min(1000 * 2 ** attempt, MAX_WAIT_MS) * (0.5 + random() * 0.5);
}

export class GatewayClient {
  private socket: SocketLike | null = null;
  private seq: number | null = null;
  private sessionId: string | null = null;
  private resumeUrl: string | null = null;
  private beat: ReturnType<typeof setTimeout> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private acked = true;
  private attempt = 0;
  private stopped = false;
  private readonly random: () => number;

  constructor(private readonly opts: GatewayOptions) {
    this.random = opts.random ?? Math.random;
  }

  start(): void {
    if (this.stopped) return;
    this.opts.onState('connecting');
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    this.socket?.close(1000, 'stopping');
  }

  private connect(): void {
    const base = this.sessionId && this.resumeUrl ? this.resumeUrl : this.opts.url;
    const socket = this.opts.makeSocket(`${base}/?v=10&encoding=json`);
    this.socket = socket;
    this.acked = true;
    socket.onmessage = (ev) => this.onFrame(socket, ev.data);
    socket.onclose = (ev) => this.onClose(socket, ev.code);
    socket.onerror = () => undefined;
  }

  private onFrame(socket: SocketLike, raw: unknown): void {
    if (socket !== this.socket) return;
    let frame: Frame;
    try {
      frame = JSON.parse(String(raw)) as Frame;
    } catch {
      return;
    }
    if (typeof frame.s === 'number') this.seq = frame.s;
    this.onOp(socket, frame);
  }

  private onOp(socket: SocketLike, frame: Frame): void {
    if (frame.op === 0) this.onDispatch(frame);
    else if (frame.op === 1) this.sendBeat();
    else if (frame.op === 7) socket.close(OWN_CLOSE, 'reconnect asked');
    else if (frame.op === 9) this.onInvalidSession(socket, frame.d === true);
    else if (frame.op === 10) this.onHello(frame.d as { heartbeat_interval: number });
    else if (frame.op === 11) this.acked = true;
  }

  private onInvalidSession(socket: SocketLike, resumable: boolean): void {
    if (!resumable) this.forgetSession();
    socket.close(OWN_CLOSE, 'invalid session');
  }

  private onDispatch(frame: Frame): void {
    if (frame.t === 'READY') {
      const d = frame.d as { session_id: string; resume_gateway_url: string };
      this.sessionId = d.session_id;
      this.resumeUrl = d.resume_gateway_url;
      this.attempt = 0;
      this.opts.onState('live');
    } else if (frame.t === 'RESUMED') {
      this.attempt = 0;
      this.opts.onState('live');
    }
    if (frame.t) this.opts.onDispatch(frame.t, frame.d);
  }

  private onHello(d: { heartbeat_interval: number }): void {
    this.clearBeat();
    this.beat = setTimeout(() => this.tick(d.heartbeat_interval), d.heartbeat_interval * this.random());
    this.send(
      this.sessionId
        ? { op: 6, d: { token: this.opts.token, session_id: this.sessionId, seq: this.seq } }
        : {
            op: 2,
            d: {
              token: this.opts.token,
              intents: INTENTS,
              shard: this.opts.shard,
              properties: { os: 'linux', browser: 'channelops', device: 'channelops' },
            },
          },
    );
  }

  private tick(interval: number): void {
    if (!this.acked) {
      this.socket?.close(OWN_CLOSE, 'no heartbeat answer');
      return;
    }
    this.acked = false;
    this.sendBeat();
    this.beat = setTimeout(() => this.tick(interval), interval);
  }

  private sendBeat(): void {
    this.send({ op: 1, d: this.seq });
  }

  private send(frame: Frame): void {
    this.socket?.send(JSON.stringify(frame));
  }

  private onClose(socket: SocketLike, code: number): void {
    if (socket !== this.socket || this.stopped) return;
    this.clearBeat();
    const reason = stopReasonFor(code);
    if (reason) {
      this.stopped = true;
      this.opts.onState('stopped', reason);
      return;
    }
    if (CLOSE_NEW_SESSION.includes(code)) this.forgetSession();
    this.opts.onState('reconnecting');
    const wait = backoffMs(this.attempt++, this.random);
    this.retry = setTimeout(() => this.connect(), wait);
  }

  private forgetSession(): void {
    this.sessionId = null;
    this.resumeUrl = null;
    this.seq = null;
  }

  private clearBeat(): void {
    if (this.beat) clearTimeout(this.beat);
    this.beat = null;
  }

  private clearTimers(): void {
    this.clearBeat();
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
  }
}
