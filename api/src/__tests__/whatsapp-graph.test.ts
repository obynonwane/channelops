import { describe, it, expect, vi, afterEach } from 'vitest';
import { graphApiBase, metaReason } from '../lib/whatsapp-graph.js';

afterEach(() => vi.unstubAllEnvs());

describe('graphApiBase', () => {
  it('defaults to v27.0 and follows WHATSAPP_GRAPH_VERSION', () => {
    expect(graphApiBase()).toBe('https://graph.facebook.com/v27.0');
    vi.stubEnv('WHATSAPP_GRAPH_VERSION', ' v25.0 ');
    expect(graphApiBase()).toBe('https://graph.facebook.com/v25.0');
  });
});

describe('metaReason', () => {
  it.each([
    [190, undefined, 'Reconnect the number'],
    [undefined, 401, 'Reconnect the number'],
    [132001, undefined, 'not approved'],
    [132015, undefined, 'not approved'],
    [132016, undefined, 'not approved'],
    [132000, undefined, 'did not match'],
    [132012, undefined, 'did not match'],
    [131026, undefined, 'cannot receive'],
    [131047, undefined, 'not written in the last 24 hours'],
    [99999, undefined, 'refused the message'],
  ])('code %s / status %s says "%s"', (code, status, text) => {
    expect(metaReason(code, status)).toContain(text);
  });
});
