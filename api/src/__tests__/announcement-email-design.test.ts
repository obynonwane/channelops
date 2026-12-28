import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../database.js';
import { announcementLangVariants, announcements, emailDesigns, variants } from '../db/index.js';
import { assertDesignedEmailFits, DESIGN_NOT_FOUND, SIGN_OFF_NEEDS_DESIGN } from '../services/announcement-design.js';
import { defaultDesign } from '../services/email-design/schema.js';
import { TOO_LARGE_MESSAGE } from '../services/email-design/render.js';
import { addTestMember, removeTestOrg, signUpTestOrg, type TestMember, type TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;
let other: TestOrg;
let viewer: TestMember;
let designId: string;
let otherDesignId: string;
let n = 0;

type Made = { id: string; emailDesign: { design: unknown; signature: string } | null; emailDesignId: string | null };

async function draft(
  extra: Record<string, unknown> = {},
): Promise<{ status: number; body: { announcement?: Made; error?: string } }> {
  const res = await org.call('POST', '/api/announcements', {
    spaceId: org.spaceId,
    title: `Design test ${n++}`,
    source: 'Hello team',
    ...extra,
  });
  return { status: res.status, body: (await res.json()) as { announcement?: Made; error?: string } };
}

async function giveEmailPreview(id: string) {
  await db
    .insert(variants)
    .values({ announcementId: id, platform: 'email', payload: { title: 'T', text: 'Hello team' } });
}

const emailPayload = async (id: string) =>
  (await db.query.variants.findFirst({ where: eq(variants.announcementId, id) }))!.payload as {
    text: string;
    design?: { accent: string; shells: { plain: { html: string }; ack: { html: string } } };
  };

async function makeDesign(who: TestOrg, spaceId: string): Promise<string> {
  const res = await who.call('POST', '/api/email-designs', {
    spaceId,
    name: `Look ${Date.now()}-${n++}`,
    content: defaultDesign(),
  });
  return ((await res.json()) as { design: { id: string } }).design.id;
}

beforeAll(async () => {
  org = await signUpTestOrg('ann-design');
  other = await signUpTestOrg('ann-design-other');
  viewer = await addTestMember(org, 'ann-design-viewer', 'space_viewer');
  designId = await makeDesign(org, org.spaceId);
  otherDesignId = await makeDesign(other, other.spaceId);
}, 120_000);

afterAll(async () => {
  await db.delete(announcements).where(eq(announcements.orgId, org.orgId));
  await db.delete(emailDesigns).where(eq(emailDesigns.orgId, org.orgId));
  await db.delete(emailDesigns).where(eq(emailDesigns.orgId, other.orgId));
  await viewer.remove();
  await removeTestOrg(org);
  await removeTestOrg(other);
});

describe('choosing a design for an announcement', () => {
  it('keeps its own copy of the design and the sender’s sign-off', async () => {
    const { status, body } = await draft({ emailDesignId: designId, emailSignature: 'Kind regards, Ada' });
    expect(status).toBe(201);
    expect(body.announcement?.emailDesignId).toBe(designId);
    expect(body.announcement?.emailDesign?.signature).toBe('Kind regards, Ada');
  });

  it('is unchanged when the saved design is edited or deleted afterwards', async () => {
    const own = await makeDesign(org, org.spaceId);
    const made = (await draft({ emailDesignId: own })).body.announcement!;
    await org.call('PATCH', `/api/email-designs/${own}`, {
      content: { ...defaultDesign(), colors: { ...defaultDesign().colors, accent: '#112233' } },
    });
    await org.call('DELETE', `/api/email-designs/${own}`);
    const row = await db.query.announcements.findFirst({ where: eq(announcements.id, made.id) });
    expect(row?.emailDesign).toEqual(made.emailDesign);
    expect(row?.emailDesignId).toBeNull();
  });

  it('refuses an unknown design, another organisation’s design and a sign-off with no design, in plain words', async () => {
    const unknown = await draft({ emailDesignId: '00000000-0000-4000-8000-000000000000' });
    const foreign = await draft({ emailDesignId: otherDesignId });
    const lone = await draft({ emailSignature: 'Ada' });
    expect([unknown.status, foreign.status, lone.status]).toEqual([400, 400, 400]);
    expect(unknown.body.error).toBe(DESIGN_NOT_FOUND);
    expect(foreign.body.error).toBe(DESIGN_NOT_FOUND);
    expect(lone.body.error).toBe(SIGN_OFF_NEEDS_DESIGN);
  });

  it('puts the design into the email Preview when it is chosen, changed or removed, and keeps the text', async () => {
    const made = (await draft()).body.announcement!;
    await giveEmailPreview(made.id);
    expect((await emailPayload(made.id)).design).toBeUndefined();

    expect(
      (await org.call('PATCH', `/api/announcements/${made.id}`, { emailDesignId: designId, emailSignature: 'Ada L.' }))
        .status,
    ).toBe(200);
    const withDesign = await emailPayload(made.id);
    expect(withDesign.text).toBe('Hello team');
    expect(withDesign.design?.shells.plain.html).toContain('Ada L.');
    expect(withDesign.design?.shells.plain.html).not.toContain('Confirm you');
    expect(withDesign.design?.shells.ack.html).toContain('Confirm you');

    await org.call('PATCH', `/api/announcements/${made.id}`, { emailSignature: 'Grace H.' });
    const kept = await db.query.announcements.findFirst({ where: eq(announcements.id, made.id) });
    expect(kept?.emailDesignId).toBe(designId);
    expect((await emailPayload(made.id)).design?.shells.plain.html).toContain('Grace H.');

    await org.call('PATCH', `/api/announcements/${made.id}`, { emailDesignId: null });
    const removed = await emailPayload(made.id);
    expect(removed.design).toBeUndefined();
    expect(removed.text).toBe('Hello team');
  });

  it('gives the other platforms a table as text, and takes it away again, while the email text stays as written', async () => {
    const res = await org.call('POST', '/api/email-designs', {
      spaceId: org.spaceId,
      name: `Table look ${Date.now()}-${n++}`,
      content: {
        ...defaultDesign(),
        blocks: [
          {
            type: 'table',
            aligns: ['left', 'right'],
            rows: [
              ['Name', 'Score'],
              ['Ada', '9'],
            ],
          },
        ],
      },
    });
    const withTable = ((await res.json()) as { design: { id: string } }).design.id;
    const made = (await draft()).body.announcement!;
    await giveEmailPreview(made.id);
    await db
      .insert(variants)
      .values({ announcementId: made.id, platform: 'slack', payload: { title: 'T', text: 'Hello team' } });
    const slackText = async () =>
      (
        (await db.query.variants.findFirst({
          where: and(eq(variants.announcementId, made.id), eq(variants.platform, 'slack')),
        }))!.payload as { text: string }
      ).text;

    await org.call('PATCH', `/api/announcements/${made.id}`, { emailDesignId: withTable });
    expect(await slackText()).toContain('Ada       9');
    expect((await emailPayload(made.id)).text).toBe('Hello team');

    await org.call('PATCH', `/api/announcements/${made.id}`, { emailDesignId: null });
    expect(await slackText()).not.toContain('Ada');
  });

  it('does not send the stored layout to the screens', async () => {
    const made = (await draft({ emailDesignId: designId })).body.announcement!;
    await giveEmailPreview(made.id);
    await org.call('PATCH', `/api/announcements/${made.id}`, { emailSignature: 'x' });
    const list = (await (await org.call('GET', `/api/announcements/${made.id}/variants`)).json()) as {
      variants: { payload: Record<string, unknown> }[];
    };
    expect(list.variants[0]?.payload['text']).toBe('Hello team');
    expect(list.variants[0]?.payload).not.toHaveProperty('design');
  });

  it('does not let a Viewer choose a design', async () => {
    const made = (await draft()).body.announcement!;
    expect((await viewer.call('PATCH', `/api/announcements/${made.id}`, { emailDesignId: designId })).status).toBe(403);
  });
});

describe('the sign-off', () => {
  it('may be cleared on a draft with no design, and may not hold text that looks like a marker', async () => {
    const made = (await draft()).body.announcement!;
    expect(
      (await org.call('PATCH', `/api/announcements/${made.id}`, { title: 'New', emailSignature: '' })).status,
    ).toBe(200);
    const withDesign = (await draft({ emailDesignId: designId })).body.announcement!;
    const res = await org.call('PATCH', `/api/announcements/${withDesign.id}`, { emailSignature: 'Re: %%SUBJECT%%' });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toContain('double percent signs');
  });
});

describe('an email too large to arrive whole', () => {
  const announcement = (text: string) => ({
    id: 'x',
    title: 'T',
    emailSubject: null,
    emailDesign: { design: defaultDesign(), signature: '' },
    text,
  });

  it('is refused with a plain message, and an email with no design is not checked', async () => {
    const made = (await draft({ emailDesignId: designId })).body.announcement!;
    await db
      .insert(variants)
      .values({ announcementId: made.id, platform: 'email', payload: { title: 'T', text: 'word '.repeat(30_000) } });
    await expect(
      assertDesignedEmailFits(db, { ...announcement(''), id: made.id, emailDesign: made.emailDesign }),
    ).rejects.toThrow(TOO_LARGE_MESSAGE);
    await expect(
      assertDesignedEmailFits(db, { ...announcement(''), id: made.id, emailDesign: null }),
    ).resolves.toBeUndefined();
  });

  it('is refused when a partner’s language version is too large, though the base email fits', async () => {
    const made = (await draft({ emailDesignId: designId })).body.announcement!;
    await db
      .insert(variants)
      .values({ announcementId: made.id, platform: 'email', payload: { title: 'T', text: 'short' } });
    await db
      .insert(announcementLangVariants)
      .values({ announcementId: made.id, language: 'fr', source: 'mot '.repeat(30_000) });
    await expect(
      assertDesignedEmailFits(db, { ...announcement(''), id: made.id, emailDesign: made.emailDesign }),
    ).rejects.toThrow(TOO_LARGE_MESSAGE);
  });

  it('refuses to save a language version that is too large for a designed email', async () => {
    const made = (await draft({ emailDesignId: designId })).body.announcement!;
    const big = await org.call('POST', `/api/announcements/${made.id}/lang-variants`, {
      language: 'de',
      source: 'Wort '.repeat(30_000),
    });
    expect(big.status).toBe(400);
    expect(((await big.json()) as { error: string }).error).toBe(TOO_LARGE_MESSAGE);
    const small = await org.call('POST', `/api/announcements/${made.id}/lang-variants`, {
      language: 'de',
      source: 'Hallo',
    });
    expect(small.status).toBe(200);
  });
});
