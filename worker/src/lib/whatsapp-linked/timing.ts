export class TimedOut extends Error {
  constructor() {
    super('timed out');
    this.name = 'TimedOut';
  }
}

/** A call to WhatsApp that never answers must not hold back the caller. */
export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimedOut()), ms);
    work.then(
      (v) => (clearTimeout(timer), resolve(v)),
      (e: unknown) => (clearTimeout(timer), reject(e instanceof Error ? e : new Error(String(e)))),
    );
  });
}

export type WaVersion = [number, number, number];

type VersionFetch = () => Promise<{ version: WaVersion; isLatest: boolean }>;

const VERSION_LOOKUP_MS = 5_000;
const VERSION_KEPT_MS = 3_600_000;
const VERSION_RETRY_MS = 60_000;

/**
 * The WhatsApp Web version to present, read from WhatsApp and kept for an hour. Without one the library's built-in
 * version is used, and WhatsApp is not asked again for a minute, so a blocked address does not slow every start.
 */
export function versionSource(
  fetchVersion: VersionFetch,
  now: () => Date = () => new Date(),
): () => Promise<WaVersion | undefined> {
  let kept: { at: number; version: WaVersion } | undefined;
  let failedAt: number | undefined;
  return async () => {
    const t = now().getTime();
    if (kept && t - kept.at < VERSION_KEPT_MS) return kept.version;
    if (failedAt !== undefined && t - failedAt < VERSION_RETRY_MS) return undefined;
    try {
      const got = await withTimeout(fetchVersion(), VERSION_LOOKUP_MS);
      if (!got.isLatest) throw new Error('no current version in the answer');
      kept = { at: t, version: got.version };
      failedAt = undefined;
      return got.version;
    } catch (err) {
      failedAt = t;
      console.error(
        '[whatsapp-linked] could not read the current WhatsApp Web version, using the built-in one:',
        err instanceof Error ? err.message : err,
      );
      return undefined;
    }
  };
}
