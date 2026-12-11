import { flutterwaveFromEnv } from './flutterwave.js';
import { registerProvider, registeredProviderNames } from './registry.js';

/** Sets up every payment provider whose keys are in the environment, and returns their names. Staff then choose among them in the admin app. */
export function registerConfiguredProviders(env: Record<string, string | undefined> = process.env): string[] {
  const flutterwave = flutterwaveFromEnv(env);
  if (flutterwave) registerProvider(flutterwave);
  else if (env['FLUTTER_WAVE_SECRET_KEY']) {
    console.warn(
      '[payments] Flutterwave is not set up: FLUTTER_WAVE_WEBHOOK_HASH is empty, so no payment could be recorded',
    );
  }
  return registeredProviderNames();
}
