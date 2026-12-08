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
  | 'dns'
  | 'connection-refused'
  | 'connection-reset'
  | 'tls'
  | 'network'
  | 'invalid-stream'
  | 'incomplete-stream'
  | 'stream-error'
  | 'no-content'
  | 'insecure-transport'
  | 'invalid-request';

/** Never carries the URL, the key, response bodies or raw error messages. */
export interface ProbeResult {
  readonly category: ProbeCategory;
  readonly detail: string;
  readonly status?: number;
  /** probe: time to response headers. Streaming: total time. */
  readonly latencyMs?: number;
  /** Streaming only: time to the first chunk carrying model output. */
  readonly ttftMs?: number;
}

export type Diagnosis = Pick<ProbeResult, 'category' | 'detail'>;
