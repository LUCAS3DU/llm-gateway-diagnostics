import type { ResolvedProviderConfig } from '../config/index.js';
import type { Diagnosis } from './types.js';

export const DEFAULT_TIMEOUT_MS = 10_000;

export function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(hostname);
}

/** Builds the endpoint URL and headers, or explains why nothing may be sent. */
export function prepareRequest(
  config: ResolvedProviderConfig,
  path: string,
): { url: URL; headers: Headers } | { refused: Diagnosis } {
  const url = new URL(`${config.baseUrl.replace(/\/+$/, '')}/${path}`);
  if (config.apiKey !== undefined && url.protocol === 'http:' && !isLoopback(url.hostname)) {
    return {
      refused: {
        category: 'insecure-transport',
        detail: 'Not sent: an API key over plain http is only allowed for localhost. Use https.',
      },
    };
  }
  const headers = new Headers();
  try {
    if (config.apiKey !== undefined) headers.set('authorization', `Bearer ${config.apiKey}`);
  } catch {
    return {
      refused: { category: 'invalid-request', detail: 'Not sent: the API key has characters not allowed in a header.' },
    };
  }
  return { url, headers };
}

const BY_STATUS: Readonly<Record<number, Diagnosis>> = {
  401: { category: 'authentication', detail: 'The gateway rejected the credentials. Check the API key.' },
  402: { category: 'payment-required', detail: 'The account has no credit or requires payment.' },
  403: { category: 'permission', detail: 'The credentials are not allowed to access this resource.' },
  404: { category: 'not-found', detail: 'Not found. Check the base URL (including a path such as /v1) and model name.' },
  408: { category: 'timeout', detail: 'The gateway reported a request timeout.' },
  429: { category: 'rate-limit', detail: 'Rate limit or quota exceeded.' },
};

/** Diagnoses a non-2xx response. */
export function diagnoseStatus({ status, headers }: Response): Diagnosis {
  if (status >= 300 && status < 400) {
    return { category: 'redirect', detail: 'Redirects are not followed. Set the final base URL.' };
  }
  const known = BY_STATUS[status];
  if (known) {
    const retryAfter = status === 429 ? headers.get('retry-after') : null;
    return retryAfter && /^\d{1,6}$/.test(retryAfter)
      ? { ...known, detail: `${known.detail} Retry after ${retryAfter} s.` }
      : known;
  }
  return status >= 500
    ? { category: 'server-error', detail: 'The gateway or its upstream failed.' }
    : { category: 'client-error', detail: 'The gateway rejected the request.' };
}

const BY_CODE: readonly (readonly [RegExp, Diagnosis['category'], string])[] = [
  [/^(ENOTFOUND|EAI_AGAIN)$/, 'dns', 'The host name could not be resolved'],
  [/^ECONNREFUSED$/, 'connection-refused', 'Nothing is accepting connections at that address'],
  [/^(ECONNRESET|EPIPE|UND_ERR_SOCKET)$/, 'connection-reset', 'The connection was closed unexpectedly'],
  [/^(ETIMEDOUT|UND_ERR_(CONNECT|HEADERS|BODY)_TIMEOUT)$/, 'timeout', 'The connection timed out'],
  [/CERT|^ERR_(TLS|SSL)|^EPROTO$/, 'tls', 'The TLS handshake or certificate check failed'],
];

/** Only the error code is used: messages from fetch can quote header values. */
export function diagnoseFailure(error: unknown, timeoutMs: number): Diagnosis {
  const failure = error as { name?: unknown; cause?: { code?: unknown } };
  if (failure.name === 'TimeoutError') {
    return { category: 'timeout', detail: `No complete response within ${timeoutMs} ms.` };
  }
  const raw = failure.cause?.code;
  const code = typeof raw === 'string' && /^[A-Z0-9_]+$/.test(raw) ? raw : undefined;
  const match = code === undefined ? undefined : BY_CODE.find(([pattern]) => pattern.test(code));
  if (match) return { category: match[1], detail: `${match[2]} (${code}).` };
  return { category: 'network', detail: `Could not complete the request${code ? ` (${code})` : ''}.` };
}
