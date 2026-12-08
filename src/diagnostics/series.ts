import type { ProbeCategory, ProbeResult } from './types.js';

/** Repeating these would only fail again or press an exhausted limit. */
const STOP_ON: ReadonlySet<ProbeCategory> = new Set<ProbeCategory>([
  'authentication',
  'permission',
  'payment-required',
  'rate-limit',
  'insecure-transport',
  'invalid-request',
]);

/** Runs up to `count` requests, one at a time. */
export async function runSeries(count: number, send: () => Promise<ProbeResult>): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  while (results.length < count) {
    const result = await send();
    results.push(result);
    if (STOP_ON.has(result.category)) break;
  }
  return results;
}

export interface TimingStats {
  readonly count: number;
  readonly min: number;
  readonly max: number;
  readonly mean: number;
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
}

/** Percentiles use the nearest-rank method, so every percentile is an observed value. */
export function timingStats(values: readonly number[]): TimingStats | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (percent: number) => sorted[Math.ceil((percent * sorted.length) / 100) - 1]!;
  return {
    count: sorted.length,
    min: sorted[0]!,
    max: sorted[sorted.length - 1]!,
    mean: Math.round(sorted.reduce((sum, value) => sum + value, 0) / sorted.length),
    p50: rank(50),
    p95: rank(95),
    p99: rank(99),
  };
}

function tally(keys: readonly (string | number)[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const key of keys) counts[key] = (counts[key] ?? 0) + 1;
  return counts;
}

/** Timing figures cover successful requests only. Timeouts are a subset of failures. */
export function summarize(results: readonly ProbeResult[]) {
  const successful = results.filter((result) => result.category === 'ok');
  return {
    sent: results.length,
    succeeded: successful.length,
    failed: results.length - successful.length,
    timeouts: results.filter((result) => result.category === 'timeout').length,
    successRate: results.length === 0 ? 0 : (successful.length * 100) / results.length,
    categories: tally(results.map((result) => result.category)),
    statuses: tally(results.flatMap((result) => (result.status === undefined ? [] : [result.status]))),
    latency: timingStats(successful.flatMap((result) => result.latencyMs ?? [])),
    ttft: timingStats(successful.flatMap((result) => result.ttftMs ?? [])),
  };
}
