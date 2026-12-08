import type { ResolvedProviderConfig } from '../config/index.js';

export const DEFAULT_TIMEOUT_MS = 10_000;

export type ProbeCategory =
  | 'ok'
  | 'unexpected-response'
  | 'redirect'
  | 'authentication'
  | 'payment-required'
  | 'permission'
  | 'not-found'
  | 'rate-limit'
  | 'client-error'
  | 'server-error'
  | 'timeout'
  | 'network'
  | 'insecure-transport'
  | 'invalid-request';

/** Never carries the URL, the key, response bodies or raw error messages. */
export interface ProbeResult {
  readonly category: ProbeCategory;
  readonly detail: string;
  readonly status?: number;
  readonly latencyMs?: number;
}

type Diagnosis = Pick<ProbeResult, 'category' | 'detail'>;

const BY_STATUS: Readonly<Record<number, Diagnosis>> = {
  401: { category: 'authentication', detail: 'The gateway rejected the credentials. Check the API key.' },
  402: { category: 'payment-required', detail: 'The account has no credit or requires payment.' },
  403: { category: 'permission', detail: 'The credentials are not allowed to access this resource.' },
  404: { category: 'not-found', detail: 'No models endpoint here. Check the base URL, including a path such as /v1.' },
  408: { category: 'timeout', detail: 'The gateway reported a request timeout.' },
  429: { category: 'rate-limit', detail: 'Rate limit or quota exceeded.' },
};

function diagnoseResponse(response: Response): Diagnosis {
  const { status, headers } = response;
  if (status >= 200 && status < 300) {
    return headers.get('content-type')?.includes('json')
      ? { category: 'ok', detail: 'The models endpoint answered with JSON. This does not prove the key can run completions.' }
      : { category: 'unexpected-response', detail: 'Success status without JSON. The base URL may not point to an API.' };
  }
  if (status >= 300 && status < 400) {
    return { category: 'redirect', detail: 'Redirects are not followed. Set the final base URL.' };
  }
  const known = BY_STATUS[status];
  if (status === 429 && known) {
    const retryAfter = headers.get('retry-after');
    return retryAfter && /^\d{1,6}$/.test(retryAfter)
      ? { ...known, detail: `${known.detail} Retry after ${retryAfter} s.` }
      : known;
  }
  if (known) return known;
  return status >= 500
    ? { category: 'server-error', detail: 'The gateway or its upstream failed.' }
    : { category: 'client-error', detail: 'The gateway rejected the request.' };
}

function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(hostname);
}

/** Only the error code is reported: messages from fetch can quote header values. */
function networkDetail(error: unknown): string {
  const code = (error as { cause?: { code?: unknown } }).cause?.code;
  return typeof code === 'string' && /^[A-Z0-9_]+$/.test(code)
    ? `Could not complete the request (${code}).`
    : 'Could not complete the request.';
}

/**
 * Sends one GET to the models endpoint, which does not run a model.
 * Latency is the time until the response headers arrive.
 */
export async function probeGateway(
  config: ResolvedProviderConfig,
  { timeoutMs = DEFAULT_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<ProbeResult> {
  const url = new URL(`${config.baseUrl.replace(/\/+$/, '')}/models`);
  if (config.apiKey !== undefined && url.protocol === 'http:' && !isLoopback(url.hostname)) {
    return {
      category: 'insecure-transport',
      detail: 'Not sent: an API key over plain http is only allowed for localhost. Use https.',
    };
  }

  const headers = new Headers({ accept: 'application/json' });
  try {
    if (config.apiKey !== undefined) headers.set('authorization', `Bearer ${config.apiKey}`);
  } catch {
    return { category: 'invalid-request', detail: 'Not sent: the API key has characters not allowed in a header.' };
  }

  const startedAt = performance.now();
  const elapsed = () => Math.round(performance.now() - startedAt);
  try {
    const response = await fetch(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    const latencyMs = elapsed();
    await response.body?.cancel();
    return { ...diagnoseResponse(response), status: response.status, latencyMs };
  } catch (error) {
    return (error as Error).name === 'TimeoutError'
      ? { category: 'timeout', detail: `No response within ${timeoutMs} ms.`, latencyMs: elapsed() }
      : { category: 'network', detail: networkDetail(error), latencyMs: elapsed() };
  }
}
