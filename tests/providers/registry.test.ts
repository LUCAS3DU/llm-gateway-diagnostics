import { describe, expect, it } from 'vitest';
import { createDefaultProviderRegistry, ProviderRegistry, type GatewayProvider } from '../../src/providers/index.js';

const fixture: GatewayProvider = {
  id: 'fixture',
  displayName: 'Fixture Gateway',
  apiKeyEnv: 'FIXTURE_API_KEY',
  baseUrlEnv: 'FIXTURE_BASE_URL',
  requiresApiKey: true,
};

describe('ProviderRegistry', () => {
  it('returns a registered provider by id', () => {
    const registry = new ProviderRegistry([fixture]);
    expect(registry.get('fixture').displayName).toBe('Fixture Gateway');
  });

  it('rejects duplicate registration', () => {
    const registry = new ProviderRegistry([fixture]);
    expect(() => registry.register(fixture)).toThrow('Provider already registered: fixture');
  });

  it('rejects unknown ids', () => {
    expect(() => new ProviderRegistry().get('missing')).toThrow('Unknown provider: missing');
  });

  it('does not let callers mutate its storage through list()', () => {
    const registry = new ProviderRegistry([fixture]);
    (registry.list() as GatewayProvider[]).pop();
    expect(registry.list()).toHaveLength(1);
  });

  it('lists the built-in providers sorted by id', () => {
    expect(createDefaultProviderRegistry().list().map((provider) => provider.id)).toEqual([
      'omniroute',
      'openai-compatible',
      'openrouter',
    ]);
  });
});
