import { createDb } from './client.js';
import { encryptPlainTextEins } from '../services/sms-registration.js';

const url = process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL is not set');
if (!process.env['BYOK_ENCRYPTION_KEY']) throw new Error('BYOK_ENCRYPTION_KEY is not set');

const changed = await encryptPlainTextEins(createDb(url));
console.log(`Encrypted ${changed} stored EIN(s).`);
process.exit(0);
