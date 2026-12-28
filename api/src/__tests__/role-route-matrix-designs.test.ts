/**
 * The role-by-route matrix for the email designs routes. A design is made by the owner (a Space Admin), so a Drafter
 * or an Operator who did not make it cannot change it; the maker's own rights are in email-design-routes.test.ts.
 */
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { emailDesigns, emailImages, emailSignatures } from '../db/index.js';
import { designContentSchema, defaultDesign } from '../services/email-design/schema.js';
import { fresh, json, roleMatrix } from './helpers/role-matrix.js';

const content = designContentSchema.parse(defaultDesign());
let counter = 0;
const unique = () => `Design ${Date.now()}-${counter++}`;

roleMatrix({
  label: 'role-matrix-designs',
  title: 'role and route matrix: email designs',
  cleanup: async (org) => {
    await getDb().delete(emailDesigns).where(eq(emailDesigns.orgId, org.orgId));
    await getDb().delete(emailImages).where(eq(emailImages.orgId, org.orgId));
    await getDb().delete(emailSignatures).where(eq(emailSignatures.orgId, org.orgId));
  },
  fill: (m) => {
    const made = async (): Promise<string> =>
      (
        await json<{ design: { id: string } }>(
          m.owner.call('POST', '/api/email-designs', { spaceId: m.spaceA, name: unique(), content }, fresh()),
        )
      ).design.id;

    m.add('GET /email-designs', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/email-designs?spaceId=${m.spaceA}`,
    }));
    m.add('GET /email-designs/:id', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/email-designs/${await made()}`,
    }));
    m.add('POST /email-designs', 'drafter', true, async () => ({
      method: 'POST',
      path: '/api/email-designs',
      body: { spaceId: m.spaceA, name: unique(), content },
    }));
    m.add('POST /email-designs/:id/copy', 'drafter', true, async () => ({
      method: 'POST',
      path: `/api/email-designs/${await made()}/copy`,
    }));
    m.add('PATCH /email-designs/:id', 'admin', true, async () => ({
      method: 'PATCH',
      path: `/api/email-designs/${await made()}`,
      body: { name: unique() },
    }));
    m.add('DELETE /email-designs/:id', 'admin', true, async () => ({
      method: 'DELETE',
      path: `/api/email-designs/${await made()}`,
    }));
    m.add('POST /email-designs/preview', 'drafter', true, async () => ({
      method: 'POST',
      path: '/api/email-designs/preview',
      body: { spaceId: m.spaceA, design: content, subject: 'S', bodyText: 'B' },
    }));
    const image = async (): Promise<string> =>
      (
        await getDb()
          .insert(emailImages)
          .values({
            orgId: m.owner.orgId,
            spaceId: m.spaceA,
            createdBy: m.owner.userId,
            name: 'a.png',
            url: `https://files.example.com/attachments/${m.owner.orgId}/designs/${Date.now()}-${counter++}.png`,
          })
          .returning({ id: emailImages.id })
      )[0]!.id;

    m.add('GET /email-images', 'viewer', true, async () => ({
      method: 'GET',
      path: `/api/email-images?spaceId=${m.spaceA}`,
    }));
    m.add('DELETE /email-images/:id', 'admin', true, async () => ({
      method: 'DELETE',
      path: `/api/email-images/${await image()}`,
    }));
    m.add('GET /email-signature', 'outsider', true, async () => ({ method: 'GET', path: '/api/email-signature' }));
    m.add('PUT /email-signature', 'outsider', true, async () => ({
      method: 'PUT',
      path: '/api/email-signature',
      body: { signature: 'Best' },
    }));
    m.add('DELETE /email-signature', 'outsider', true, async () => ({
      method: 'DELETE',
      path: '/api/email-signature',
    }));
    m.add('POST /email-designs/images', 'drafter', false, async () => ({
      method: 'POST',
      path: `/api/email-designs/images?spaceId=${m.spaceA}`,
    }));
  },
});
