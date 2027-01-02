import { describe, expect, it } from 'vitest';
import {
  bytesMatch,
  effectiveType,
  isAccepted,
  isSendableOnLinked,
  kindOf,
  maxBytes,
  targetProblems,
  voiceProblem,
  type AttachmentDetail,
} from '../lib/attachment-kinds.js';
import { attachmentProblem } from '../services/announcement-recipients.js';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const limits = { image: 16, video: 64, audio: 16, document: 100 };
const webp = (() => {
  const out = new Uint8Array(16);
  [...'RIFF'].forEach((ch, i) => (out[i] = ch.charCodeAt(0)));
  [...'WEBP'].forEach((ch, i) => (out[8 + i] = ch.charCodeAt(0)));
  return out;
})();
const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16 - b.length).fill(0)]);
const text = (t: string, at = 0) => {
  const out = new Uint8Array(16);
  [...t].forEach((ch, i) => (out[at + i] = ch.charCodeAt(0)));
  return out;
};

describe('file types', () => {
  it('knows which files a linked number can send and which only other platforms take', () => {
    for (const t of [
      'image/jpeg',
      'image/png',
      'image/webp',
      'video/mp4',
      'audio/mpeg',
      'audio/ogg',
      'application/pdf',
      DOCX,
      'text/calendar',
    ])
      expect([t, isSendableOnLinked(t)]).toEqual([t, true]);
    for (const t of ['image/gif', 'text/plain']) expect([isAccepted(t), isSendableOnLinked(t)]).toEqual([true, false]);
    expect(isAccepted('application/x-msdownload')).toBe(false);
  });

  it('reads calendar and Office files from their extension when the browser sends no useful type', () => {
    expect(effectiveType('meeting.ics', '')).toBe('text/calendar');
    expect(effectiveType('plan.DOCX', 'application/octet-stream')).toBe(DOCX);
    expect(effectiveType('photo.jpg', 'image/jpeg')).toBe('image/jpeg');
  });

  it('has the default limits for each kind, and 25 MB for the types only other platforms take', () => {
    expect(maxBytes('image/png', limits)).toBe(16 * 1048576);
    expect(maxBytes('video/mp4', limits)).toBe(64 * 1048576);
    expect(maxBytes('application/pdf', limits)).toBe(100 * 1048576);
    expect(maxBytes('image/gif', limits)).toBe(25 * 1048576);
    expect(maxBytes('image/png', { ...limits, image: 5 })).toBe(5 * 1048576);
  });

  it('makes an OGG audio file a voice note only when asked, and refuses an MP3 as a voice note', () => {
    expect(kindOf('audio/ogg', true)).toBe('voice');
    expect(kindOf('audio/ogg', false)).toBe('audio');
    expect(kindOf('audio/mpeg', false)).toBe('audio');
    expect(voiceProblem('audio/mpeg', true)).toMatch(/OGG/);
    expect(voiceProblem('audio/ogg', true)).toBeNull();
    expect(voiceProblem('audio/mpeg', false)).toBeNull();
  });
});

describe('the first bytes of a file', () => {
  it('agree with the type it claims', () => {
    expect(bytesMatch('image/jpeg', bytes(0xff, 0xd8, 0xff))).toBe(true);
    expect(bytesMatch('image/png', bytes(0x89, 0x50, 0x4e, 0x47))).toBe(true);
    expect(bytesMatch('image/webp', webp)).toBe(true);
    expect(bytesMatch('audio/mpeg', text('ID3'))).toBe(true);
    expect(bytesMatch('audio/mpeg', bytes(0xff, 0xfb))).toBe(true);
    expect(bytesMatch('audio/ogg', text('OggS'))).toBe(true);
    expect(bytesMatch('application/pdf', text('%PDF'))).toBe(true);
    expect(bytesMatch(DOCX, bytes(0x50, 0x4b, 0x03, 0x04))).toBe(true);
    expect(bytesMatch('text/calendar', text('BEGIN:VCALENDAR'))).toBe(true);
  });

  it('do not let a renamed file through', () => {
    expect(bytesMatch('image/png', text('%PDF'))).toBe(false);
    expect(bytesMatch('application/pdf', bytes(0xff, 0xd8, 0xff))).toBe(false);
    expect(bytesMatch('video/mp4', bytes(0x50, 0x4b, 0x03, 0x04))).toBe(false);
    expect(bytesMatch('text/calendar', text('hello'))).toBe(false);
  });
});

const file = (name: string, mimeType: string, kind: AttachmentDetail['kind']) => ({ name, mimeType, kind });

describe('what a group or a channel takes', () => {
  const report = file('report.docx', DOCX, 'document');
  const photo = file('photo.jpg', 'image/jpeg', 'image');
  const clip = file('clip.mp4', 'video/mp4', 'video');

  it('lets a group take every supported kind', () => {
    expect(
      targetProblems(
        [report, photo, clip, file('a.ogg', 'audio/ogg', 'voice'), file('p.pdf', 'application/pdf', 'document')],
        {
          name: 'Partners',
          isChannel: false,
        },
      ),
    ).toEqual([]);
  });

  it('lets a channel take photos and videos', () => {
    expect(targetProblems([photo, clip], { name: 'News', isChannel: true })).toEqual([]);
  });

  it('refuses an Office document, a PDF and audio on a channel, in plain words', () => {
    expect(targetProblems([report], { name: 'News', isChannel: true })).toEqual([
      'Channel News takes photos and videos only. Remove report.docx or choose groups instead.',
    ]);
    expect(
      targetProblems([file('p.pdf', 'application/pdf', 'document')], { name: 'News', isChannel: true }),
    ).toHaveLength(1);
    expect(targetProblems([file('a.mp3', 'audio/mpeg', 'audio')], { name: 'News', isChannel: true })).toHaveLength(1);
  });

  it('refuses a GIF or text file for any linked target', () => {
    const gif = file('fun.gif', 'image/gif', 'image');
    expect(targetProblems([gif], { name: 'Partners', isChannel: false })[0]).toMatch(
      /cannot be sent from a linked WhatsApp number/,
    );
  });
});

describe('an announcement that goes to linked WhatsApp channels', () => {
  const docx = [{ url: 'u', name: 'report.docx', mimeType: DOCX, size: 1, kind: 'document' as const }];
  const channel = { platform: 'whatsapp', externalId: '120363@newsletter', name: 'Partner news' };
  const group = { platform: 'whatsapp', externalId: '120363@g.us', name: 'Partners' };

  it('is refused for a channel and names the file and the channel', () => {
    expect(attachmentProblem({ attachments: docx }, [group, channel])).toBe(
      'Channel Partner news takes photos and videos only. Remove report.docx or choose groups instead.',
    );
  });

  it('is allowed for groups, for other platforms and for the official WhatsApp route', () => {
    expect(attachmentProblem({ attachments: docx }, [group])).toBeNull();
    expect(
      attachmentProblem({ attachments: docx }, [{ platform: 'slack', externalId: 'C1@newsletter', name: 'x' }]),
    ).toBeNull();
    expect(
      attachmentProblem({ attachments: docx }, [{ platform: 'whatsapp', externalId: '2348000000000', name: 'x' }]),
    ).toBeNull();
    expect(attachmentProblem({ attachments: [] }, [channel])).toBeNull();
  });
});
