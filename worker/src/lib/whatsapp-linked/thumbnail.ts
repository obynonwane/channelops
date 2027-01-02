import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const TRIES: string[][] = [['-ss', '1'], []];

/**
 * Only local files are read and a photo is read as a picture, whatever its bytes look like: a page we do not control can
 * serve a playlist or a script with an image type, and ffmpeg must not follow it to another file or address.
 */
function ffmpegArgs(kind: 'image' | 'video', f: { seek: string[]; input: string; output: string }): string[] {
  const asPicture = kind === 'image' ? ['-f', 'image2'] : [];
  const scale = ['-frames:v', '1', '-vf', 'scale=100:-2', '-q:v', '6'];
  return [
    '-y',
    '-loglevel',
    'error',
    '-protocol_whitelist',
    'file',
    ...asPicture,
    ...f.seek,
    '-i',
    f.input,
    ...scale,
    f.output,
  ];
}

/**
 * A small JPEG picture of a photo or of a video's first seconds, made with ffmpeg. Null when there is no ffmpeg or the
 * file has no picture to take, so a file is sent without a thumbnail and never fails for lack of one.
 */
export async function thumbnailOf(data: Buffer, kind: 'image' | 'video'): Promise<Buffer | null> {
  const dir = await mkdtemp(join(tmpdir(), 'wal-thumb-'));
  try {
    const input = join(dir, 'input');
    const output = join(dir, 'thumb.jpg');
    await writeFile(input, data);
    for (const seek of kind === 'video' ? TRIES : [[]]) {
      try {
        await run('ffmpeg', ffmpegArgs(kind, { seek, input, output }), { timeout: 15_000 });
        return await readFile(output);
      } catch {
        continue;
      }
    }
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
