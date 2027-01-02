import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const TRIES: string[][] = [['-ss', '1'], []];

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
        await run(
          'ffmpeg',
          [
            '-y',
            '-loglevel',
            'error',
            ...seek,
            '-i',
            input,
            '-frames:v',
            '1',
            '-vf',
            'scale=100:-2',
            '-q:v',
            '6',
            output,
          ],
          {
            timeout: 15_000,
          },
        );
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
