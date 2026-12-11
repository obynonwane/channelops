import { flutterwaveFromEnv } from './flutterwave.js';
import { registerProvider, registeredProviderNames } from './registry.js';

/** Sets up every payment provider whose keys are in the environment, and returns their names. Staff then choose among them in the admin app. */
export function registerConfiguredProviders(env: Record<string, string | undefined> = process.env): string[] {
  const flutterwave = flutterwaveFromEnv(env);
  if (flutterwave) {
    registerProvider(flutterwave);
    if (!env['FLUTTER_WAVE_WEBHOOK_HASH']) {
      console.warn('[payments] FLUTTER_WAVE_WEBHOOK_HASH is not set: every Flutterwave webhook will be refused');
    }
  }
  return registeredProviderNames();
}
