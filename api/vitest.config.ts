import { defineConfig } from 'vitest/config';

// These files write system_settings rows that other files read, so they run one at a time.
const SETTINGS_FILES = [
  'src/__tests__/sms-retry-given-up.test.ts',
  'src/__tests__/sms-number-credits.test.ts',
  'src/__tests__/monitoring-credits.test.ts',
  'src/__tests__/ai-credits.test.ts',
  'src/__tests__/seat-removal-holds.test.ts',
  'src/__tests__/credit-holds.test.ts',
  'src/__tests__/admin-credit-settings.test.ts',
  'src/__tests__/allowance.test.ts',
  'src/__tests__/admin-staff-actions.test.ts',
  'src/__tests__/auth-signup.test.ts',
  'src/__tests__/billing-charges.test.ts',
  'src/__tests__/billing-core.test.ts',
  'src/__tests__/credit-purchase.test.ts',
  'src/__tests__/subscription-routes.test.ts',
  'src/__tests__/payment-providers.test.ts',
  'src/__tests__/seat-removal.test.ts',
  'src/__tests__/send-credits.test.ts',
  'src/__tests__/system-settings-db-read.test.ts',
];

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 30_000,
    sequence: { concurrent: false },
    setupFiles: ['./src/__tests__/setup.ts'],
    projects: [
      {
        extends: true,
        test: { name: 'settings', include: SETTINGS_FILES, fileParallelism: false },
      },
      {
        extends: true,
        test: { name: 'default', include: ['src/__tests__/**/*.test.ts'], exclude: SETTINGS_FILES },
      },
    ],
  },
});
