import { describe, it, expect } from 'vitest';
import { attachmentNote, fileNameOf, sentUpdate } from '../lib/send-result.js';

describe('fileNameOf', () => {
  it('keeps only the file name, without the path or a query string', () => {
    expect(fileNameOf('https://cdn.example.com/a/b/report.pdf?sig=SECRET#x')).toBe('report.pdf');
  });

  it('falls back to a plain word for a link with no file name', () => {
    expect(fileNameOf('https://cdn.example.com/')).toBe('attachment');
    expect(fileNameOf('not a url')).toBe('attachment');
  });
});

describe('attachmentNote', () => {
  it('is undefined when nothing failed', () => {
    expect(attachmentNote([], 3)).toBeUndefined();
  });

  it('counts and names the files that did not arrive', () => {
    expect(attachmentNote(['b.pdf'], 2)).toBe('Sent, but 1 of 2 attachments did not arrive: b.pdf.');
    expect(attachmentNote(['x.pdf'], 1)).toBe('Sent, but 1 of 1 attachment did not arrive: x.pdf.');
    expect(attachmentNote(['a.pdf', 'b.pdf'], 2)).toBe('Sent, but 2 of 2 attachments did not arrive: a.pdf, b.pdf.');
  });
});

describe('sentUpdate', () => {
  it('records the message id and keeps the note on a sent delivery', () => {
    expect(sentUpdate('m1', 'a note')).toMatchObject({ status: 'sent', messageId: 'm1', error: 'a note' });
  });

  it('clears an earlier failure message when there is no note', () => {
    expect(sentUpdate('m1')).toMatchObject({ status: 'sent', messageId: 'm1', error: null });
  });
});

describe('sentUpdate: message ids of a split message', () => {
  it('records every part id in order', () => {
    expect(sentUpdate('m1', undefined, ['m1', 'm2', 'm3'])).toMatchObject({ messageIds: ['m1', 'm2', 'm3'] });
  });

  it('clears the ids of an earlier attempt when this send has none', () => {
    expect(sentUpdate('m1')).toMatchObject({ messageIds: null });
  });
});
