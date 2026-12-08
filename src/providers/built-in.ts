import { ProviderRegistry } from './registry.js';
import type { GatewayProvider } from './types.js';

const builtInProviders: readonly GatewayProvider[] = [
  {
    id: 'omniroute',
    displayName: 'OmniRoute',
    apiKeyEnv: 'OMNIROUTE_API_KEY',
    baseUrlEnv: 'OMNIROUTE_BASE_URL',
    requiresApiKey: true,
  },
  {
    id: 'openai-compatible',
    displayName: 'OpenAI-compatible',
    apiKeyEnv: 'OPENAI_COMPATIBLE_API_KEY',
    baseUrlEnv: 'OPENAI_COMPATIBLE_BASE_URL',
    requiresApiKey: false,
  },
  {
    id: 'openrouter',
    displayName: 'OpenRouter',
    apiKeyEnv: 'OPENROUTER_API_KEY',
    baseUrlEnv: 'OPENROUTER_BASE_URL',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    requiresApiKey: true,
  },
];

export function createDefaultProviderRegistry(): ProviderRegistry {
  return new ProviderRegistry(builtInProviders);
}
