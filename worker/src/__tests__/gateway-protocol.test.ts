import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GatewayClient, INTENTS, backoffMs, stopReasonFor, type SocketLike } from '../gateway/protocol.js';

class FakeSocket implements SocketLike {
  sent: Array<{ op: number; d?: Record<string, unknown> | number | null }> = [];
  closed: number | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code: number }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(readonly url: string) {}
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close(code = 1000) {
    this.closed = code;
    this.onclose?.({ code });
  }
  receive(frame: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
}

let sockets: FakeSocket[];
let states: Array<[string, string | undefined]>;
let events: Array<[string, unknown]>;

function client() {
  return new GatewayClient({
    token: 'T',
    url: 'wss://gw.test',
    shard: [0, 1],
    makeSocket: (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s;
    },
    onDispatch: (e, d) => events.push([e, d]),
    onState: (s, r) => states.push([s, r]),
    random: () => 1,
  });
}

const last = () => sockets[sockets.length - 1]!;
const hello = (s: FakeSocket) => s.receive({ op: 10, d: { heartbeat_interval: 1000 } });
const ready = (s: FakeSocket) =>
  s.receive({ op: 0, s: 1, t: 'READY', d: { session_id: 'S1', resume_gateway_url: 'wss://resume.test' } });

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  states = [];
  events = [];
});
afterEach(() => vi.useRealTimers());

describe('GatewayClient', () => {
  it('identifies with the four intents and goes live on READY', () => {
    const c = client();
    c.start();
    expect(last().url).toBe('wss://gw.test/?v=10&encoding=json');
    hello(last());
    const identify = last().sent[0]!;
    expect(identify.op).toBe(2);
    expect((identify.d as Record<string, unknown>)['intents']).toBe(INTENTS);
    expect(INTENTS & (1 << 15)).not.toBe(0);
    expect((identify.d as Record<string, unknown>)['shard']).toEqual([0, 1]);
    ready(last());
    expect(states.at(-1)).toEqual(['live', undefined]);
  });

  it('hands other events to the handler', () => {
    const c = client();
    c.start();
    hello(last());
    last().receive({ op: 0, s: 2, t: 'MESSAGE_CREATE', d: { id: '1' } });
    expect(events).toEqual([['MESSAGE_CREATE', { id: '1' }]]);
  });

  it('sends heartbeats with the last sequence number', () => {
    const c = client();
    c.start();
    hello(last());
    ready(last());
    vi.advanceTimersByTime(1000);
    expect(last().sent.at(-1)).toEqual({ op: 1, d: 1 });
  });

  it('reconnects when a heartbeat is not answered, and resumes the session', () => {
    const c = client();
    c.start();
    hello(last());
    ready(last());
    vi.advanceTimersByTime(1000);
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(1);
    expect(states.at(-1)![0]).toBe('reconnecting');
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);
    expect(last().url).toBe('wss://resume.test/?v=10&encoding=json');
    hello(last());
    expect(last().sent[0]).toEqual({ op: 6, d: { token: 'T', session_id: 'S1', seq: 1 } });
  });

  it('keeps going when each heartbeat is answered', () => {
    const c = client();
    c.start();
    hello(last());
    ready(last());
    vi.advanceTimersByTime(1000);
    last().receive({ op: 11 });
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(1);
  });

  it('starts a new session after an invalid session that cannot resume', () => {
    const c = client();
    c.start();
    hello(last());
    ready(last());
    last().receive({ op: 9, d: false });
    vi.advanceTimersByTime(1000);
    expect(last().url).toBe('wss://gw.test/?v=10&encoding=json');
    hello(last());
    expect(last().sent[0]!.op).toBe(2);
  });

  it('reconnects when Discord asks it to', () => {
    const c = client();
    c.start();
    hello(last());
    ready(last());
    last().receive({ op: 7 });
    expect(states.at(-1)![0]).toBe('reconnecting');
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);
  });

  it('waits longer after each failed attempt', () => {
    const c = client();
    c.start();
    last().close(1006);
    vi.advanceTimersByTime(1000);
    expect(sockets).toHaveLength(2);
    last().close(1006);
    vi.advanceTimersByTime(1999);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);
  });

  it.each([
    [4004, 'bad-token'],
    [4014, 'needs-intent'],
    [4013, 'needs-intent'],
    [4010, 'refused'],
  ])('stops for close code %i and does not retry', (code, reason) => {
    const c = client();
    c.start();
    last().close(code);
    expect(states.at(-1)).toEqual(['stopped', reason]);
    vi.advanceTimersByTime(120_000);
    expect(sockets).toHaveLength(1);
  });

  it('forgets the session after close 4007', () => {
    const c = client();
    c.start();
    hello(last());
    ready(last());
    last().close(4007);
    vi.advanceTimersByTime(1000);
    expect(last().url).toBe('wss://gw.test/?v=10&encoding=json');
  });

  it('stop closes the socket and does not reconnect', () => {
    const c = client();
    c.start();
    c.stop();
    vi.advanceTimersByTime(120_000);
    expect(sockets).toHaveLength(1);
    expect(last().closed).toBe(1000);
  });

  it('does not connect when started after it was stopped', () => {
    const c = client();
    c.stop();
    c.start();
    expect(sockets).toHaveLength(0);
  });

  it('ignores frames that are not JSON', () => {
    const c = client();
    c.start();
    last().onmessage?.({ data: 'nope' });
    expect(events).toEqual([]);
  });
});

describe('backoff and close codes', () => {
  it('caps the wait at a minute', () => {
    expect(backoffMs(20, () => 1)).toBe(60_000);
    expect(backoffMs(0, () => 0)).toBe(500);
  });
  it('treats ordinary closes as retryable', () => {
    expect(stopReasonFor(1006)).toBeNull();
    expect(stopReasonFor(4000)).toBeNull();
  });
});
