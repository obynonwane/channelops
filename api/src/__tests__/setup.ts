import { vi } from 'vitest';
import { existsSync } from 'fs';
import { resolve } from 'path';
import { assertThrowawayDatabase } from './test-db-guard.js';

// Load .env before any test module imports so env-gated services (BA, DB) initialize correctly.
const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}

assertThrowawayDatabase(process.env['DATABASE_URL'], process.env['ALLOW_REMOTE_TEST_DB'] === '1');

// DNS is never asked in tests: no name has records, and a test that wants records mocks this module itself.
vi.mock('../services/dns-lookup.js', () => ({ txtRecords: async () => [] }));
