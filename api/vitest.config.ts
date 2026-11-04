import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 30_000,
    sequence: { concurrent: false },
    include: ['src/__tests__/**/*.test.ts'],
    setupFiles: ['./src/__tests__/setup.ts'],
    // Vitest v5 top-level thread caps (poolOptions was removed in v4).
    // PostgreSQL max_connections = 60; with max:3 per pool this keeps
    // total connections well below that limit regardless of worker count.
    maxWorkers: 10,
    minWorkers: 1,
  },
});
