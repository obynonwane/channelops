import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { AttachmentsField, choiceOf, kindLabel, type Attachment } from '../components/AttachmentsField';
import { FileProblemNote, LinkWarnings } from '../components/ComposerNotes';
import { linkWarnings } from '../lib/link-warnings';

afterEach(cleanup);

function Harness({ start = [] as Attachment[], seen }: { start?: Attachment[]; seen?: (a: Attachment[]) => void }) {
  const [value, setValue] = useState(start);
  return (
    <AttachmentsField
      value={value}
      onChange={(next) => {
        setValue(next);
        seen?.(next);
      }}
    />
  );
}

const ogg: Attachment = {
  name: 'note.ogg',
  size: 2048,
  type: 'audio/ogg',
  url: 'https://f.test/note.ogg',
  kind: 'audio',
};

describe('the file list of a message', () => {
  it('names the kind of each file in plain words', () => {
    expect(kindLabel({ kind: 'image', type: 'image/png' })).toBe('Photo');
    expect(kindLabel({ kind: 'video', type: 'video/mp4' })).toBe('Video');
    expect(kindLabel({ kind: 'audio', type: 'audio/mpeg' })).toBe('Audio');
    expect(kindLabel({ kind: 'voice', type: 'audio/ogg' })).toBe('Voice note');
    expect(kindLabel({ kind: 'document', type: 'application/pdf' })).toBe('Document');
    expect(kindLabel({ type: 'video/mp4' })).toBe('Video');
    expect(kindLabel({ type: '' })).toBe('');
  });

  it('offers to send an OGG file as a voice note, and remembers the choice', () => {
    const seen: Attachment[][] = [];
    render(<Harness start={[ogg]} seen={(a) => seen.push(a)} />);
    expect(screen.getByText('Audio')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Send as a voice note'));
    expect(seen.at(-1)?.[0]?.voice).toBe(true);
    expect(screen.getByText('Voice note')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Send as a voice note'));
    expect(seen.at(-1)?.[0]?.voice).toBe(false);
  });

  it('does not offer a voice note for an MP3 or a photo', () => {
    render(
      <Harness
        start={[
          { name: 'song.mp3', size: 1, type: 'audio/mpeg', url: 'https://f.test/s.mp3', kind: 'audio' },
          { name: 'a.png', size: 1, type: 'image/png', url: 'https://f.test/a.png', kind: 'image' },
        ]}
      />,
    );
    expect(screen.queryByLabelText('Send as a voice note')).toBeNull();
  });

  it('shows a saved voice note as one, and says nothing about the choice until the person changes it', () => {
    const saved: Attachment = { ...ogg, kind: 'voice' };
    render(<Harness start={[saved]} />);
    expect(screen.getByText('Voice note')).toBeTruthy();
    expect((screen.getByLabelText('Send as a voice note') as HTMLInputElement).checked).toBe(true);
    expect(choiceOf(saved)).toEqual({ url: saved.url });
    expect(choiceOf({ ...saved, voice: false })).toEqual({ url: saved.url, voice: false });
  });

  it('lists the kinds it takes, in plain words', () => {
    render(<Harness />);
    expect(screen.getByText(/Photos, video, audio, PDF, Word, Excel or calendar files/)).toBeTruthy();
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    for (const type of ['video/mp4', 'audio/ogg', '.ics', '.pdf']) expect(input.accept).toContain(type);
  });
});

describe('attaching a file', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn()));
  afterEach(() => vi.unstubAllGlobals());

  const pick = (file: File) => {
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
  };

  it('adds the file with the kind the api gives it', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(
        JSON.stringify({
          url: 'https://f.test/v.mp4',
          name: 'v.mp4',
          size: 5,
          type: 'video/mp4',
          mimeType: 'video/mp4',
          kind: 'video',
        }),
        { status: 201 },
      ),
    );
    render(<Harness />);
    pick(new File(['x'], 'v.mp4', { type: 'video/mp4' }));
    await waitFor(() => expect(screen.getByText('Video')).toBeTruthy());
    expect(screen.getByText('v.mp4')).toBeTruthy();
  });

  it('shows the api’s reason when it refuses a file, and a plain one when the web server does', async () => {
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'File too large. The limit for this kind of file is 16 MB.' }), {
          status: 400,
        }),
      )
      .mockResolvedValueOnce(new Response('', { status: 413 }));
    render(<Harness />);
    pick(new File(['x'], 'big.jpg', { type: 'image/jpeg' }));
    await waitFor(() =>
      expect(screen.getByText('File too large. The limit for this kind of file is 16 MB.')).toBeTruthy(),
    );
    pick(new File(['x'], 'huge.pdf', { type: 'application/pdf' }));
    await waitFor(() => expect(screen.getByText('huge.pdf is too large to upload. Try a smaller file.')).toBeTruthy());
  });
});

describe('notes under the message', () => {
  it('warns about each shortened link, once, and about nothing else', () => {
    expect(linkWarnings('Sign up https://bit.ly/a and https://www.bit.ly/b, or https://example.com')).toEqual([
      'bit.ly is a link shortener. WhatsApp can treat shortened links as spam, so use the full address if you can.',
    ]);
    expect(linkWarnings('https://example.com/x')).toEqual([]);
    render(<LinkWarnings text="Go to https://t.co/xyz" />);
    expect(screen.getAllByRole('status')).toHaveLength(1);
    cleanup();
    render(<LinkWarnings text="No links" />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows the reason a chosen channel cannot take a file, and nothing when it can', () => {
    render(
      <FileProblemNote problem="Channel News takes photos and videos only. Remove a.pdf or choose groups instead." />,
    );
    expect(screen.getByRole('status').textContent).toMatch(/Channel News takes photos and videos only/);
    cleanup();
    render(<FileProblemNote problem={null} />);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
