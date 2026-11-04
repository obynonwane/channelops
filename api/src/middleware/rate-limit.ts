import type { Context, Next } from 'hono';

const WINDOW_MS = 60_000;

interface Bucket {
  count: number;
  resetAt: number;
}

export function rateLimit(limitOrGetter: number | (() => number) = 60) {
  const getLimit = typeof limitOrGetter === 'function' ? limitOrGetter : () => limitOrGetter;
  // Each limiter gets its own store so different rate limits don't share counts.
  const store = new Map<string, Bucket>();
  setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of store) {
      if (now > bucket.resetAt) store.delete(key);
    }
  }, 5 * 60_000);

  return async (c: Context, next: Next): Promise<Response | void> => {
    const limit = getLimit();
    const key = (c.req.header('x-forwarded-for') ?? c.req.header('cf-connecting-ip') ?? 'local')
      .split(',')[0]!
      .trim();
    const now = Date.now();
    let bucket = store.get(key);

    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 1, resetAt: now + WINDOW_MS };
      store.set(key, bucket);
    } else {
      bucket.count++;
    }

    const remaining = Math.max(0, limit - bucket.count);
    const reset = Math.ceil(bucket.resetAt / 1000);

    c.header('X-RateLimit-Limit', String(limit));
    c.header('X-RateLimit-Remaining', String(remaining));
    c.header('X-RateLimit-Reset', String(reset));

    if (bucket.count > limit) {
      return c.json({ error: 'Too many requests. Please slow down.' }, 429);
    }

    await next();
  };
}
