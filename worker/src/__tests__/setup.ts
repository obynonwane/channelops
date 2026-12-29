import { vi } from 'vitest';

vi.mock('../lib/email-limit.js', () => ({
  EMAIL_LIMIT_NOTE: 'Held: this sending domain reached its daily email limit. It will go out automatically tomorrow.',
  EmailLimitReached: class EmailLimitReached extends Error {},
  holdForEmailLimit: async () => undefined,
  withEmailLimit: async <T>(_db: unknown, _who: unknown, send: () => Promise<T>) => send(),
}));
