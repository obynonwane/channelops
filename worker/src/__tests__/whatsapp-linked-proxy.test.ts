import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { encryptSecret } from '../db/lib/secrets.js';
import { agentFromEncrypted } from '../lib/whatsapp-linked/proxy.js';

describe('agentFromEncrypted', () => {
  beforeEach(() => vi.stubEnv('BETTER_AUTH_SECRET', 'a-test-secret-for-the-proxy-tests'));
  afterEach(() => vi.unstubAllEnvs());

  it('gives no agent for a number without a proxy', () => {
    expect(agentFromEncrypted(null)).toBeUndefined();
    expect(agentFromEncrypted(undefined)).toBeUndefined();
    expect(agentFromEncrypted('')).toBeUndefined();
  });

  it('reads the stored address and routes through it', () => {
    const agent = agentFromEncrypted(encryptSecret('http://user:pass@proxy.example.test:8080'));
    expect(agent).toBeInstanceOf(HttpsProxyAgent);
    expect((agent as unknown as HttpsProxyAgent<string>).proxy.hostname).toBe('proxy.example.test');
    expect((agent as unknown as HttpsProxyAgent<string>).proxy.port).toBe('8080');
  });

  it('throws for a proxy it cannot read, rather than connecting directly', () => {
    expect(() => agentFromEncrypted('not-a-stored-secret')).toThrow();
    const stored = encryptSecret('http://proxy.example.test:8080');
    vi.stubEnv('BETTER_AUTH_SECRET', 'a-different-secret');
    expect(() => agentFromEncrypted(stored)).toThrow();
  });
});
