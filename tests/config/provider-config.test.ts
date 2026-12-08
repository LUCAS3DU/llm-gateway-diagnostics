import { describe, expect, it } from 'vitest';
import { resolveProviderConfig } from '../../src/config/index.js';
import { createDefaultProviderRegistry } from '../../src/providers/index.js';

const registry = createDefaultProviderRegistry();
const openrouter = registry.get('openrouter');
const omniroute = registry.get('omniroute');
const generic = registry.get('openai-compatible');

describe('resolveProviderConfig', () => {
  it('applies the OpenRouter default URL', () => {
    expect(resolveProviderConfig(openrouter, { OPENROUTER_API_KEY: 'sk-test-only' }).baseUrl).toBe(
      'https://openrouter.ai/api/v1',
    );
  });

  it('uses an explicit URL and preserves the key verbatim', () => {
    expect(
      resolveProviderConfig(omniroute, {
        OMNIROUTE_BASE_URL: 'http://localhost:20128/v1',
        OMNIROUTE_API_KEY: 'sk.test+[key]',
      }),
    ).toEqual({ providerId: 'omniroute', baseUrl: 'http://localhost:20128/v1', apiKey: 'sk.test+[key]' });
  });

  it('requires a base URL where there is no default', () => {
    expect(() => resolveProviderConfig(omniroute, { OMNIROUTE_API_KEY: 'sk-test-only' })).toThrow(
      'Missing required environment variable: OMNIROUTE_BASE_URL',
    );
  });

  it.each([undefined, '', '   '])('treats the key %j as missing', (value) => {
    expect(() => resolveProviderConfig(openrouter, { OPENROUTER_API_KEY: value })).toThrow(
      'Missing required environment variable: OPENROUTER_API_KEY',
    );
  });

  it.each([
    'file:///tmp/key=value?secret=do-not-echo',
    'https://user:do-not-echo@example.test/v1',
    'https://example.test/v1?api_key=do-not-echo',
    'https://example.test/v1#do-not-echo',
    'not a url do-not-echo',
  ])('rejects unsafe URL %# without echoing it', (url) => {
    let message = '';
    try {
      resolveProviderConfig(generic, { OPENAI_COMPATIBLE_BASE_URL: url });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('Invalid URL in OPENAI_COMPATIBLE_BASE_URL');
    expect(message).not.toContain('do-not-echo');
    expect(message).not.toContain('key=value');
  });

  it('allows a generic gateway without a key', () => {
    expect(
      resolveProviderConfig(generic, { OPENAI_COMPATIBLE_BASE_URL: 'http://localhost:11434/v1' }),
    ).not.toHaveProperty('apiKey');
  });
});
