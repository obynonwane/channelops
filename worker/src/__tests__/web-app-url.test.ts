import { describe, it, expect, afterEach, vi } from 'vitest';
import { webAppUrl } from '../lib/web-app-url.js';

describe('webAppUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('prefers WEB_APP_URL over APP_URL', () => {
    vi.stubEnv('WEB_APP_URL', 'https://app.example.com');
    vi.stubEnv('APP_URL', 'https://api.example.com');
    expect(webAppUrl()).toBe('https://app.example.com');
  });

  it('falls back to APP_URL for existing deployments', () => {
    vi.stubEnv('WEB_APP_URL', '');
    vi.stubEnv('APP_URL', 'https://legacy.example.com');
    expect(webAppUrl()).toBe('https://legacy.example.com');
  });

  it('treats an empty WEB_APP_URL as unset', () => {
    vi.stubEnv('WEB_APP_URL', '');
    vi.stubEnv('APP_URL', '');
    expect(webAppUrl()).toBe('https://app.channelops.io');
  });

  it('uses the default fallback when nothing is set', () => {
    vi.stubEnv('WEB_APP_URL', '');
    vi.stubEnv('APP_URL', '');
    expect(webAppUrl()).toBe('https://app.channelops.io');
  });

  it('uses a caller-supplied fallback when nothing is set', () => {
    vi.stubEnv('WEB_APP_URL', '');
    vi.stubEnv('APP_URL', '');
    expect(webAppUrl('http://localhost:3000')).toBe('http://localhost:3000');
  });
});
