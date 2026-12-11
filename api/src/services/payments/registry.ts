import type { PaymentProvider } from './provider.js';

const providers = new Map<string, PaymentProvider>();

export class UnknownProviderError extends Error {
  constructor(name: string) {
    super(`No payment provider is set up under the name "${name}"`);
  }
}

export function registerProvider(provider: PaymentProvider): void {
  providers.set(provider.name, provider);
}

export function getProvider(name: string): PaymentProvider {
  const found = providers.get(name);
  if (!found) throw new UnknownProviderError(name);
  return found;
}

export function registeredProviderNames(): string[] {
  return [...providers.keys()].sort();
}

export function clearProviders(): void {
  providers.clear();
}
