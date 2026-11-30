import { describe, it, expect, vi, afterEach } from 'vitest';
import { webAppUrl } from '../lib/web-url.js';

describe('webAppUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const clear = () => {
    vi.stubEnv('WEB_APP_URL', '');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
    vi.stubEnv('APP_URL', '');
  };

  it('prefers WEB_APP_URL over the older names', () => {
    clear();
    vi.stubEnv('WEB_APP_URL', 'https://app.example.com');
    vi.stubEnv('APP_URL', 'https://api.example.com');
    expect(webAppUrl()).toBe('https://app.example.com');
  });

  it('falls back to NEXT_PUBLIC_APP_URL, then APP_URL (single-origin setups), then the default', () => {
    clear();
    vi.stubEnv('APP_URL', 'https://one.example.com');
    expect(webAppUrl()).toBe('https://one.example.com');
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://pub.example.com');
    expect(webAppUrl()).toBe('https://pub.example.com');
    clear();
    expect(webAppUrl('https://fallback.test')).toBe('https://fallback.test');
    expect(webAppUrl()).toBe('http://localhost:3000');
  });

  it('strips trailing slashes so CORS origins and links match exactly', () => {
    clear();
    vi.stubEnv('WEB_APP_URL', 'https://app.example.com//');
    expect(webAppUrl()).toBe('https://app.example.com');
  });
});
