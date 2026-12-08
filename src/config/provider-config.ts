import type { GatewayProvider } from '../providers/index.js';

export interface ResolvedProviderConfig {
  readonly providerId: string;
  readonly baseUrl: string;
  readonly apiKey?: string;
}

function readVariable(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name];
  return value === undefined || value.trim() === '' ? undefined : value;
}

/** Error messages name the variable and never include its value. */
function assertSafeUrl(value: string, name: string): void {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  const safe =
    url !== undefined &&
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    url.username === '' &&
    url.password === '' &&
    url.search === '' &&
    url.hash === '';
  if (!safe) {
    throw new Error(`Invalid URL in ${name}: use http or https, without credentials, query string or fragment`);
  }
}

export function resolveProviderConfig(provider: GatewayProvider, env: NodeJS.ProcessEnv): ResolvedProviderConfig {
  const baseUrl = readVariable(env, provider.baseUrlEnv) ?? provider.defaultBaseUrl;
  if (baseUrl === undefined) {
    throw new Error(`Missing required environment variable: ${provider.baseUrlEnv}`);
  }
  assertSafeUrl(baseUrl, provider.baseUrlEnv);

  const apiKey = readVariable(env, provider.apiKeyEnv);
  if (apiKey === undefined && provider.requiresApiKey) {
    throw new Error(`Missing required environment variable: ${provider.apiKeyEnv}`);
  }

  return { providerId: provider.id, baseUrl, ...(apiKey === undefined ? {} : { apiKey }) };
}
