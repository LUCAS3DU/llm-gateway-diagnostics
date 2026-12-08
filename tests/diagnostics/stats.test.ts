import { describe, expect, it } from 'vitest';
import { runSeries, summarize, timingStats, type ProbeResult } from '../../src/diagnostics/index.js';

const result = (category: ProbeResult['category'], latencyMs?: number, status?: number): ProbeResult => ({
  category,
  detail: '',
  ...(latencyMs === undefined ? {} : { latencyMs }),
  ...(status === undefined ? {} : { status }),
});

describe('timingStats', () => {
  it('uses nearest-rank percentiles', () => {
    const values = Array.from({ length: 100 }, (_, index) => 100 - index);
    expect(timingStats(values)).toEqual({ count: 100, min: 1, max: 100, mean: 51, p50: 50, p95: 95, p99: 99 });
  });

  it('handles a single sample and no samples', () => {
    expect(timingStats([7])).toEqual({ count: 1, min: 7, max: 7, mean: 7, p50: 7, p95: 7, p99: 7 });
    expect(timingStats([])).toBeUndefined();
  });
});

describe('summarize', () => {
  it('counts successes, failures, timeouts, categories and statuses', () => {
    const summary = summarize([
      result('ok', 10, 200),
      result('ok', 30, 200),
      result('timeout', 5000),
      result('server-error', 1, 503),
    ]);
    expect(summary).toMatchObject({
      sent: 4,
      succeeded: 2,
      failed: 2,
      timeouts: 1,
      successRate: 50,
      categories: { ok: 2, timeout: 1, 'server-error': 1 },
      statuses: { 200: 2, 503: 1 },
    });
    // Failed requests do not distort the latency figures.
    expect(summary.latency).toMatchObject({ count: 2, min: 10, max: 30, mean: 20 });
  });
});

describe('runSeries', () => {
  it('runs sequentially the requested number of times', async () => {
    let active = 0;
    let peak = 0;
    const results = await runSeries(5, async () => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return result('ok', 1);
    });
    expect(results).toHaveLength(5);
    expect(peak).toBe(1);
  });

  it.each(['authentication', 'permission', 'payment-required', 'rate-limit', 'insecure-transport', 'invalid-request'] as const)(
    'stops after %s',
    async (category) => {
      expect(await runSeries(5, async () => result(category))).toHaveLength(1);
    },
  );

  it('continues after transient failures', async () => {
    expect(await runSeries(3, async () => result('server-error'))).toHaveLength(3);
  });
});
