import { createServer, type Server } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { scanBuffer, scannerConfigured } from '../lib/virus-scan.js';

let server: Server | undefined;

/** A stand-in for clamd that reads an INSTREAM and answers with the given text. */
async function clamd(answer: string | null): Promise<{ port: number; received: () => Buffer }> {
  const chunks: Buffer[] = [];
  server = createServer((socket) => {
    socket.on('data', (data) => {
      chunks.push(data);
      if (data.subarray(-4).equals(Buffer.alloc(4))) {
        if (answer === null) socket.destroy();
        else socket.end(`${answer}\0`);
      }
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return { port: typeof address === 'object' && address ? address.port : 0, received: () => Buffer.concat(chunks) };
}

afterEach(() => {
  server?.close();
  server = undefined;
  vi.unstubAllEnvs();
});

describe('virus scan', () => {
  it('is not configured without a host, and answers unavailable, not clean', async () => {
    vi.stubEnv('CLAMAV_HOST', '');
    expect(scannerConfigured()).toBe(false);
    expect(await scanBuffer(Buffer.from('x'))).toBe('unavailable');
  });

  it('says clean when the daemon answers OK, and sends the bytes in the INSTREAM framing', async () => {
    const daemon = await clamd('stream: OK');
    vi.stubEnv('CLAMAV_HOST', '127.0.0.1');
    vi.stubEnv('CLAMAV_PORT', String(daemon.port));
    expect(await scanBuffer(Buffer.from('hello'))).toBe('clean');
    const sent = daemon.received();
    expect(sent.subarray(0, 10).toString()).toBe('zINSTREAM\0');
    expect(sent.readUInt32BE(10)).toBe(5);
    expect(sent.subarray(14, 19).toString()).toBe('hello');
  });

  it('says infected when the daemon reports a signature', async () => {
    const daemon = await clamd('stream: Eicar-Signature FOUND');
    vi.stubEnv('CLAMAV_HOST', '127.0.0.1');
    vi.stubEnv('CLAMAV_PORT', String(daemon.port));
    expect(await scanBuffer(Buffer.from('X5O!P%@AP'))).toBe('infected');
  });

  it('says unavailable when the daemon reports an error or drops the connection', async () => {
    const errored = await clamd('INSTREAM size limit exceeded. ERROR');
    vi.stubEnv('CLAMAV_HOST', '127.0.0.1');
    vi.stubEnv('CLAMAV_PORT', String(errored.port));
    expect(await scanBuffer(Buffer.from('x'))).toBe('unavailable');
    server?.close();
    const dropped = await clamd(null);
    vi.stubEnv('CLAMAV_PORT', String(dropped.port));
    expect(await scanBuffer(Buffer.from('x'))).toBe('unavailable');
  });

  it('says unavailable when nothing is listening', async () => {
    vi.stubEnv('CLAMAV_HOST', '127.0.0.1');
    vi.stubEnv('CLAMAV_PORT', '1');
    expect(await scanBuffer(Buffer.from('x'))).toBe('unavailable');
  });
});
