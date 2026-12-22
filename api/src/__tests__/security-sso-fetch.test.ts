import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { generate } from 'selfsigned';

const fetchPublicHttpsText = vi.fn();

async function pem() {
  return (await generate([{ name: 'commonName', value: 'idp' }], { keySize: 2048, algorithm: 'sha256' })).cert;
}
const bare = (p: string) => p.replace(/-----[A-Z ]+-----|\s+/g, '');
const idp = (inner: string) => `<IDPSSODescriptor>${inner}</IDPSSODescriptor>`;
const keyDescriptor = (use: string, p: string) =>
  `<KeyDescriptor use="${use}"><X509Data><X509Certificate>${bare(p)}</X509Certificate></X509Data></KeyDescriptor>`;
const saveSsoConfig = vi.fn();
const getUserOrgRole = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}), getOwnerDb: () => ({}) }));
vi.mock('../auth.js', () => ({ getAuth: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));
vi.mock('../lib/safe-fetch.js', () => ({ fetchPublicHttpsText }));
vi.mock('../repositories/sso-configs.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  saveSsoConfig,
  getSsoConfig: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../repositories/orgs.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getOrg: vi.fn().mockResolvedValue({ ssoOnly: false }),
}));
vi.mock('../repositories/users.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserOrgRole,
}));

const { securityRoute } = await import('../routes/security.js');
const app = new Hono().route('/api/security', securityRoute);
const put = (body: unknown) =>
  app.request('/api/security/sso', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  getUserOrgRole.mockResolvedValue({ orgRole: 'org_admin' });
});

describe('PUT /api/security/sso with an IdP metadata address', () => {
  it('refuses an address the fetch helper rejects, saving nothing and saying why', async () => {
    fetchPublicHttpsText.mockRejectedValueOnce(
      new Error('That address is not allowed: it points at a private or internal network.'),
    );
    const res = await put({ idpMetadataUrl: 'https://169.254.169.254/latest/meta-data/' });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('not allowed');
    expect(saveSsoConfig).not.toHaveBeenCalled();
  });

  it('reads the entity id, sign-on address and certificate from the fetched metadata', async () => {
    const cert = await pem();
    fetchPublicHttpsText.mockResolvedValueOnce(
      `<EntityDescriptor entityID="https://idp.example.com/e"><SingleSignOnService Binding="x" Location="https://idp.example.com/sso"/>${idp(keyDescriptor('signing', cert))}</EntityDescriptor>`,
    );
    expect((await put({ idpMetadataUrl: 'https://idp.example.com/m.xml' })).status).toBe(200);
    expect(fetchPublicHttpsText).toHaveBeenCalledWith('https://idp.example.com/m.xml');
    expect(saveSsoConfig.mock.calls[0]?.[2]).toMatchObject({
      idpEntityId: 'https://idp.example.com/e',
      idpSsoUrl: 'https://idp.example.com/sso',
    });
    expect(saveSsoConfig.mock.calls[0]?.[2].idpCertificate).toContain(bare(cert).slice(0, 60));
  });

  it('saves every signing certificate in the metadata and leaves out the encryption one', async () => {
    const [old, next, enc] = [await pem(), await pem(), await pem()];
    fetchPublicHttpsText.mockResolvedValueOnce(
      `<EntityDescriptor entityID="e">${idp(keyDescriptor('signing', old) + keyDescriptor('signing', next) + keyDescriptor('encryption', enc))}</EntityDescriptor>`,
    );
    expect((await put({ idpMetadataUrl: 'https://idp.example.com/m.xml' })).status).toBe(200);
    const saved = saveSsoConfig.mock.calls[0]?.[2].idpCertificate as string;
    expect(saved).toContain(bare(old).slice(0, 60));
    expect(saved).toContain(bare(next).slice(0, 60));
    expect(saved).not.toContain(bare(enc).slice(0, 60));
  });

  it('refuses metadata with no usable certificate, saving nothing, and says so plainly', async () => {
    fetchPublicHttpsText.mockResolvedValueOnce('<EntityDescriptor entityID="e"></EntityDescriptor>');
    const res = await put({ idpMetadataUrl: 'https://idp.example.com/m.xml' });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('no signing certificate');
    expect(saveSsoConfig).not.toHaveBeenCalled();
  });

  it('does not fetch anything when no metadata address is given', async () => {
    expect((await put({ idpEntityId: 'e', idpSsoUrl: 'https://idp.example.com/sso' })).status).toBe(200);
    expect(fetchPublicHttpsText).not.toHaveBeenCalled();
  });

  it('still refuses non-admins before fetching', async () => {
    getUserOrgRole.mockResolvedValueOnce({ orgRole: null });
    expect((await put({ idpMetadataUrl: 'https://idp.example.com/m.xml' })).status).toBe(403);
    expect(fetchPublicHttpsText).not.toHaveBeenCalled();
  });
});
