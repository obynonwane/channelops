import { describe, expect, it } from 'vitest';
import { renderEmail, renderShell, MAX_BYTES, WARN_BYTES, type RenderInput } from '../services/email-design/render.js';
import { fillMarkers, MARKERS } from '../services/email-design/markers.js';
import { bandSection, contrastOn, mix } from '../services/email-design/mjml.js';
import {
  defaultDesign,
  designContentSchema,
  emailDesignSnapshotSchema,
  imageAddressesOf,
} from '../services/email-design/schema.js';
import { sniffImage } from '../services/email-design/images.js';

const base = (over: Partial<RenderInput> = {}): RenderInput => ({
  design: defaultDesign(),
  signature: '',
  subject: 'Monthly update',
  bodyText: 'Hello partners.\n\nSee https://example.com/notes?a=1&b=2 for details.',
  orgName: 'Acme',
  ack: false,
  ...over,
});

describe('renderEmail', () => {
  it('uses the colours of the design', async () => {
    const design = defaultDesign();
    design.colors = { page: '#112233', card: '#FFFFEE', accent: '#00AA55', text: '#101010' };
    const { html } = await renderEmail(base({ design }));
    for (const colour of ['#112233', '#FFFFEE', '#00AA55']) expect(html.toLowerCase()).toContain(colour.toLowerCase());
  });

  it('shows a coloured top band even with no text, so the colour is visible', async () => {
    const design = defaultDesign();
    design.header = { text: '', background: '#0F3D6B', imageUrl: null, textColor: null };
    const { html } = await renderEmail(base({ design }));
    expect(html.toLowerCase()).toContain('#0f3d6b');
  });

  it('shows a coloured bottom band with no text, and nothing when a band is empty', async () => {
    const design = defaultDesign();
    design.footer = { text: '', background: '#0A5C36', imageUrl: null, textColor: null };
    expect((await renderEmail(base({ design }))).html.toLowerCase()).toContain('#0a5c36');
    expect(bandSection(defaultDesign().header, '#FFFFFF', null)).toBe('');
  });

  it('shows the logo, the header and footer texts and a header image', async () => {
    const design = defaultDesign();
    design.logoUrl = 'https://files.example.com/logo.png';
    design.header = {
      text: 'Acme Partners',
      background: '#0F3D6B',
      imageUrl: 'https://files.example.com/bg.png',
      textColor: null,
    };
    design.footer = { text: 'Acme Inc, 1 Main St', background: '#EEEEEE', imageUrl: null, textColor: null };
    const { html } = await renderEmail(base({ design }));
    expect(html).toContain('https://files.example.com/logo.png');
    expect(html).toContain('Acme Partners');
    expect(html).toContain('Acme Inc, 1 Main St');
    expect(html).toContain('https://files.example.com/bg.png');
    expect(html).toContain('v:rect');
  });

  it('puts light text on a dark colour behind a header picture when no colour was chosen', async () => {
    const design = defaultDesign();
    design.header = { text: 'Acme', background: null, imageUrl: 'https://files.example.com/bg.png', textColor: null };
    const { html } = await renderEmail(base({ design }));
    expect(html.toLowerCase()).toContain('#1f1f1f');
    expect(html).toMatch(/color:#FFFFFF[^>]*>Acme/i);
  });

  it('chooses readable header text on a dark and on a light background', () => {
    expect(contrastOn('#0F3D6B')).toBe('#FFFFFF');
    expect(contrastOn('#FAFAFA')).toBe('#1A1A1A');
  });

  it('adds the sign-off only when the sender wrote one', async () => {
    const without = await renderEmail(base());
    const withSign = await renderEmail(base({ signature: 'Best,\nThe Acme team' }));
    expect(without.html).not.toContain('The Acme team');
    expect(withSign.html).toContain('Best,<br>The Acme team');
    expect(withSign.text).toContain('Best,\nThe Acme team');
  });

  it('keeps a marker for every link each recipient gets, and a plain-text copy', async () => {
    const plain = await renderEmail(base());
    expect(plain.html).toContain(MARKERS.unsubscribe);
    expect(plain.html).not.toContain(MARKERS.confirm);
    const acked = await renderEmail(base({ ack: true }));
    for (const marker of [MARKERS.confirm, MARKERS.extend, MARKERS.unsubscribe]) {
      expect(acked.html).toContain(marker);
      expect(acked.text).toContain(marker);
    }
    expect(acked.text).toContain('Hello partners.');
  });

  it('fills the markers with one recipient’s own links', async () => {
    const { html, text } = await renderEmail(base({ ack: true }));
    const links = {
      unsubscribe: 'https://app.example.com/u/a&b',
      confirm: 'https://api.example.com/ack/t',
      extend: 'https://api.example.com/ack/extend?token=t',
    };
    const filled = fillMarkers(html, links, 'html');
    expect(filled).toContain('https://app.example.com/u/a&amp;b');
    expect(filled).not.toContain('%%');
    expect(fillMarkers(text, links, 'text')).toContain('https://app.example.com/u/a&b');
  });

  it('escapes what a person types, so it can never run as markup', async () => {
    const design = defaultDesign();
    design.header.text = '<script>alert(1)</script>';
    design.footer.text = '"><img src=x onerror=alert(2)>';
    const { html } = await renderEmail(
      base({
        design,
        subject: '<b>Hi</b>',
        bodyText: '<img src=x onerror=alert(3)>',
        signature: '<iframe src="https://evil.example"></iframe>',
        orgName: '<u>Acme</u>',
      }),
    );
    for (const raw of ['<script', '<img src=x', '<iframe', '<b>Hi', '<u>Acme']) expect(html).not.toContain(raw);
    expect(html).toContain('&lt;script&gt;');
  });

  it('turns web addresses in the text into links in the accent colour', async () => {
    const design = defaultDesign();
    design.colors.accent = '#00AA55';
    const { html } = await renderEmail(base({ design }));
    expect(html).toMatch(/<a href="https:\/\/example\.com\/notes\?a=1&amp;b=2" style="color:#00AA55/);
  });

  it('warns when the email is getting large and refuses one that is too large', async () => {
    const empty = await renderEmail(base({ bodyText: '' }));
    const sized = (target: number) => 'x'.repeat(target - empty.bytes);
    const mid = await renderEmail(base({ bodyText: sized(WARN_BYTES + 2_000) }));
    expect(mid.tooLarge).toBe(false);
    expect(mid.warnings).toHaveLength(1);
    const big = await renderEmail(base({ bodyText: sized(MAX_BYTES + 2_000) }));
    expect(big.tooLarge).toBe(true);
    expect(empty.warnings).toEqual([]);
  });
});

describe('design data', () => {
  it('accepts the default design and refuses a bad colour or an insecure image', () => {
    expect(designContentSchema.safeParse(defaultDesign()).success).toBe(true);
    expect(
      designContentSchema.safeParse({ ...defaultDesign(), colors: { ...defaultDesign().colors, accent: 'red' } })
        .success,
    ).toBe(false);
    expect(designContentSchema.safeParse({ ...defaultDesign(), logoUrl: 'http://example.com/a.png' }).success).toBe(
      false,
    );
    expect(designContentSchema.safeParse({ ...defaultDesign(), logoUrl: 'javascript:alert(1)' }).success).toBe(false);
    expect(designContentSchema.safeParse({ ...defaultDesign(), font: 'comic' }).success).toBe(false);
  });

  it('lists every image a design uses, and keeps a snapshot with the sign-off', () => {
    const design = defaultDesign();
    design.logoUrl = 'https://a.example/l.png';
    design.footer.imageUrl = 'https://a.example/f.png';
    expect(imageAddressesOf(design)).toEqual(['https://a.example/l.png', 'https://a.example/f.png']);
    expect(emailDesignSnapshotSchema.parse({ design, signature: 'Best' }).signature).toBe('Best');
  });
});

describe('sniffImage', () => {
  it('knows a picture by its first bytes, not by its name', () => {
    expect(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))?.ext).toBe('png');
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.ext).toBe('jpg');
    expect(sniffImage(Buffer.from('GIF89a....'))?.ext).toBe('gif');
    expect(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))?.ext).toBe('webp');
    expect(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImage(Buffer.from('<?php echo 1;'))).toBeNull();
  });
});

describe('renderShell', () => {
  it('keeps a marker for the subject, the body and the organisation, and fills to the same email as a full render', async () => {
    const input = base({ ack: true, signature: 'Ada' });
    const shell = await renderShell({ design: input.design, signature: 'Ada', ack: true });
    for (const marker of [MARKERS.subject, MARKERS.body, MARKERS.orgName, MARKERS.confirm]) {
      expect(shell.html).toContain(marker);
    }
    const body = '<p>Hello</p>';
    const filled = fillMarkers(shell.html, { subject: 'A & B', body, orgName: 'Acme' }, 'html');
    expect(filled).toContain('A &amp; B');
    expect(filled).toContain(body);
    expect(filled).not.toContain(MARKERS.subject);
    expect(fillMarkers(shell.text, { body: 'Hello', subject: 'S' }, 'text')).toContain('Hello');
  });

  it('does not let a value that looks like a marker be filled twice', async () => {
    const shell = await renderShell({ design: defaultDesign(), signature: '', ack: false });
    const filled = fillMarkers(shell.html, { subject: MARKERS.unsubscribe, unsubscribe: 'https://x.test/u' }, 'html');
    expect(filled).toContain(MARKERS.unsubscribe);
    expect(filled).toContain('https://x.test/u');
  });
});

describe('mix', () => {
  it('returns the ends and the middle as upper-case hex', () => {
    expect(mix('#000000', '#FFFFFF', 0)).toBe('#000000');
    expect(mix('#000000', '#FFFFFF', 1)).toBe('#FFFFFF');
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
});
