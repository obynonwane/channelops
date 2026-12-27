import { createConnection } from 'node:net';

export type ScanResult = 'clean' | 'infected' | 'unavailable';

const CHUNK = 64 * 1024;
const TIMEOUT_MS = 30_000;

/** True when a ClamAV daemon is named in the environment. Without one nothing is scanned and no received file is kept. */
export function scannerConfigured(): boolean {
  return Boolean(process.env['CLAMAV_HOST']?.trim());
}

function frames(bytes: Buffer): Buffer[] {
  const out: Buffer[] = [Buffer.from('zINSTREAM\0')];
  for (let at = 0; at < bytes.length; at += CHUNK) {
    const part = bytes.subarray(at, at + CHUNK);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(part.length);
    out.push(length, part);
  }
  out.push(Buffer.alloc(4));
  return out;
}

function verdict(reply: string): ScanResult {
  if (reply.endsWith('OK')) return 'clean';
  if (reply.endsWith('FOUND')) return 'infected';
  return 'unavailable';
}

/**
 * Scans bytes with ClamAV over its INSTREAM protocol. `unavailable` means no answer could be had (not configured, refused,
 * timed out, or the daemon reported an error), never that the file is safe.
 */
export function scanBuffer(bytes: Buffer): Promise<ScanResult> {
  const host = process.env['CLAMAV_HOST']?.trim();
  if (!host) return Promise.resolve('unavailable');
  const configured = Number(process.env['CLAMAV_PORT']);
  const port = Number.isInteger(configured) && configured > 0 ? configured : 3310;
  return new Promise((resolve) => {
    const socket = createConnection({ host, port });
    let reply = '';
    let done = false;
    const finish = (result: ScanResult) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(TIMEOUT_MS, () => finish('unavailable'));
    socket.on('error', () => finish('unavailable'));
    socket.on('data', (data) => {
      reply += data.toString('utf8');
    });
    socket.on('end', () => finish(verdict(reply.replace(/\0/g, '').trim())));
    socket.on('connect', () => {
      for (const frame of frames(bytes)) socket.write(frame);
    });
  });
}
