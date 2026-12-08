import type { ResolvedProviderConfig } from '../config/index.js';
import { DEFAULT_TIMEOUT_MS, diagnoseFailure, diagnoseStatus, prepareRequest } from './request.js';
import type { ProbeResult } from './types.js';

/**
 * Sends one GET to the models endpoint, which does not run a model.
 * Latency is the time until the response headers arrive.
 */
export async function probeGateway(
  config: ResolvedProviderConfig,
  { timeoutMs = DEFAULT_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<ProbeResult> {
  const request = prepareRequest(config, 'models');
  if ('refused' in request) return request.refused;
  request.headers.set('accept', 'application/json');

  const startedAt = performance.now();
  const elapsed = () => Math.round(performance.now() - startedAt);
  try {
    const response = await fetch(request.url, {
      headers: request.headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const latencyMs = elapsed();
    await response.body?.cancel();
    const diagnosis = !response.ok
      ? diagnoseStatus(response)
      : response.headers.get('content-type')?.includes('json')
        ? ({
            category: 'ok',
            detail: 'The models endpoint answered with JSON. This does not prove the key can run completions.',
          } as const)
        : ({
            category: 'unexpected-response',
            detail: 'Success status without JSON. The base URL may not point to an API.',
          } as const);
    return { ...diagnosis, status: response.status, latencyMs };
  } catch (error) {
    return { ...diagnoseFailure(error, timeoutMs), latencyMs: elapsed() };
  }
}
