import { summarize, type ProbeResult, type TimingStats } from './diagnostics/index.js';

type Kind = 'probe' | 'stream';

function single(result: ProbeResult, kind: Kind): string[] {
  return [
    `Result: ${result.category}`,
    ...(result.status === undefined ? [] : [`HTTP status: ${result.status}`]),
    ...(result.ttftMs === undefined ? [] : [`Time to first token: ${result.ttftMs} ms`]),
    ...(result.latencyMs === undefined
      ? []
      : [`${kind === 'stream' ? 'Total time' : 'Latency'}: ${result.latencyMs} ms`]),
    `Detail: ${result.detail}`,
  ];
}

function timing(label: string, stats: TimingStats | undefined): string {
  return stats
    ? `${label} (ms): min ${stats.min}, mean ${stats.mean}, max ${stats.max}, ` +
        `P50 ${stats.p50}, P95 ${stats.p95}, P99 ${stats.p99}`
    : `${label} (ms): no successful requests`;
}

const counts = (record: Record<string, number>) =>
  Object.entries(record)
    .map(([key, value]) => `${key}=${value}`)
    .join(', ');

function series(results: readonly ProbeResult[], requested: number, kind: Kind): string[] {
  const summary = summarize(results);
  const rate = summary.successRate.toFixed(1);
  const last = results[results.length - 1]!;
  const details = new Map(results.filter((r) => r.category !== 'ok').map((r) => [r.category, r.detail]));
  const statuses = counts(summary.statuses);
  return [
    `Requests sent: ${summary.sent} of ${requested}`,
    ...(summary.sent < requested ? [`Stopped early: ${last.category}`] : []),
    `Succeeded: ${summary.succeeded} (${rate}%)`,
    `Failed: ${summary.failed} (timeouts: ${summary.timeouts})`,
    `Results: ${counts(summary.categories)}`,
    ...(statuses ? [`HTTP statuses: ${statuses}`] : []),
    ...(kind === 'stream'
      ? [timing('Time to first token', summary.ttft), timing('Total time', summary.latency)]
      : [timing('Latency', summary.latency)]),
    ...(summary.succeeded > 0 && summary.succeeded < 100
      ? ['Note: with this few samples, high percentiles are at or near the maximum.']
      : []),
    ...[...details].map(([category, detail]) => `${category}: ${detail}`),
  ];
}

export function formatReport(results: readonly ProbeResult[], requested: number, kind: Kind): string {
  const lines = requested === 1 ? single(results[0]!, kind) : series(results, requested, kind);
  return `${lines.join('\n')}\n`;
}
