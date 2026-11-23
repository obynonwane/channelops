import { describe, it, expect, afterEach, vi } from 'vitest';
import { apiPublicUrl } from '../lib/public-url.js';

describe('apiPublicUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('uses APP_URL when set', () => {
    vi.stubEnv('APP_URL', 'https://api.example.com');
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://legacy.example.com');
    expect(apiPublicUrl()).toBe('https://api.example.com');
  });

  it('falls back to the legacy NEXT_PUBLIC_API_URL', () => {
    vi.stubEnv('APP_URL', '');
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://legacy.example.com');
    expect(apiPublicUrl()).toBe('https://legacy.example.com');
  });

  it('defaults to localhost:3001 when neither is set', () => {
    vi.stubEnv('APP_URL', '');
    vi.stubEnv('NEXT_PUBLIC_API_URL', '');
    expect(apiPublicUrl()).toBe('http://localhost:3001');
  });
});
