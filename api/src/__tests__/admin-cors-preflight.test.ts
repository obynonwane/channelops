import { describe, it, expect } from 'vitest';
import { app } from '../app.js';

const preflight = (headers: string, origin = 'http://localhost:3002') =>
  app.request('/admin/managed-requests', {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'GET',
      'Access-Control-Request-Headers': headers,
    },
  });

describe('the admin app calling the api from its own origin', () => {
  it('may send the signed-in admin email, so the page is not blocked by the browser', async () => {
    const res = await preflight('authorization,content-type,x-admin-email');
    expect(res.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('x-admin-email');
  });

  it('still allows the headers it allowed before', async () => {
    const res = await preflight('authorization,content-type,x-api-key');
    const allowed = res.headers.get('access-control-allow-headers')?.toLowerCase() ?? '';
    expect(allowed).toContain('authorization');
    expect(allowed).toContain('content-type');
    expect(allowed).toContain('x-api-key');
  });
});
