import { existsSync } from 'fs';
import { resolve } from 'path';

// Load .env before any test module imports so env-gated services (BA, DB) initialize correctly.
const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath)) {
  process.loadEnvFile(envPath);
}
