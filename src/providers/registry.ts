import type { GatewayProvider } from './types.js';

export class ProviderRegistry {
  readonly #providers = new Map<string, GatewayProvider>();

  constructor(providers: Iterable<GatewayProvider> = []) {
    for (const provider of providers) this.register(provider);
  }

  register(provider: GatewayProvider): void {
    if (this.#providers.has(provider.id)) {
      throw new Error(`Provider already registered: ${provider.id}`);
    }
    this.#providers.set(provider.id, provider);
  }

  get(id: string): GatewayProvider {
    const provider = this.#providers.get(id);
    if (!provider) throw new Error(`Unknown provider: ${id}`);
    return provider;
  }

  /** Returns a new array sorted by id. */
  list(): readonly GatewayProvider[] {
    return [...this.#providers.values()].sort((a, b) => a.id.localeCompare(b.id, 'en'));
  }
}
