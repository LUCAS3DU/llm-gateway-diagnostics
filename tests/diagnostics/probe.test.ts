import { afterEach, describe, expect, it } from 'vitest';
import { probeGateway } from '../../src/diagnostics/index.js';
import { respond, startFakeGateway, type FakeGateway } from '../helpers/server.js';

let gateway: FakeGateway | undefined;

afterEach(async () => {
  await gateway?.close();
  gateway = undefined;
});

async function start(...args: Parameters<typeof startFakeGateway>) {
  gateway = await startFakeGateway(...args);
  return { providerId: 'openai-compatible', baseUrl: gateway.baseUrl };
}

describe('probeGateway', () => {
  it('sends an authenticated GET to <baseUrl>/models', async () => {
    const config = await start(respond(200));
    const result = await probeGateway({ ...config, baseUrl: `${config.baseUrl}/`, apiKey: 'sk-test-only' });
    expect(result).toMatchObject({ category: 'ok', status: 200 });
    expect(gateway!.requests).toHaveLength(1);
    expect(gateway!.requests[0]).toMatchObject({ method: 'GET', url: '/v1/models' });
    expect(gateway!.requests[0]!.headers.authorization).toBe('Bearer sk-test-only');
  });

  it('sends no Authorization header without a key', async () => {
    await probeGateway(await start(respond(200)));
    expect(gateway!.requests[0]!.headers.authorization).toBeUndefined();
  });

  it('measures the time until the response headers arrive', async () => {
    const config = await start((request, response) => {
      setTimeout(() => respond(200)(request, response), 80);
    });
    const { latencyMs } = await probeGateway(config);
    expect(latencyMs).toBeGreaterThanOrEqual(70);
    expect(latencyMs).toBeLessThan(5000);
  });

  it.each([
    [400, 'client-error'],
    [401, 'authentication'],
    [402, 'payment-required'],
    [403, 'permission'],
    [404, 'not-found'],
    [408, 'timeout'],
    [429, 'rate-limit'],
    [500, 'server-error'],
    [503, 'server-error'],
  ])('classifies HTTP %i as %s', async (status, category) => {
    const result = await probeGateway(await start(respond(status)));
    expect(result).toMatchObject({ category, status });
  });

  it('reports a numeric Retry-After', async () => {
    const result = await probeGateway(await start(respond(429, { 'retry-after': '30' })));
    expect(result.detail).toContain('Retry after 30 s');
  });

  it('does not copy a non-numeric Retry-After into the report', async () => {
    const result = await probeGateway(await start(respond(429, { 'retry-after': 'do-not-echo' })));
    expect(result.detail).not.toContain('do-not-echo');
  });

  it('never includes the response body in the report', async () => {
    const result = await probeGateway(await start(respond(401, {}, '{"error":"bad key do-not-echo"}')));
    expect(JSON.stringify(result)).not.toContain('do-not-echo');
  });

  it('does not follow redirects', async () => {
    const config = await start(respond(302, { location: '/elsewhere' }));
    const result = await probeGateway({ ...config, apiKey: 'sk-test-only' });
    expect(result).toMatchObject({ category: 'redirect', status: 302 });
    expect(gateway!.requests).toHaveLength(1);
  });

  it('flags a successful non-JSON response', async () => {
    const config = await start(respond(200, { 'content-type': 'text/html' }, '<html></html>'));
    expect(await probeGateway(config)).toMatchObject({ category: 'unexpected-response', status: 200 });
  });

  it('times out when the gateway does not answer', async () => {
    const result = await probeGateway(await start(() => {}), { timeoutMs: 100 });
    expect(result.category).toBe('timeout');
    expect(result).not.toHaveProperty('status');
    expect(result.detail).toContain('100 ms');
  });

  it('reports a refused connection as a network error', async () => {
    const config = await start(respond(200));
    await gateway!.close();
    const result = await probeGateway(config);
    expect(result.category).toBe('network');
    expect(result.detail).toContain('ECONNREFUSED');
  });

  it('does not leak a key that cannot be sent as a header', async () => {
    const config = await start(respond(200));
    const result = await probeGateway({ ...config, apiKey: 'sk-test\ndo-not-echo' });
    expect(result.category).toBe('invalid-request');
    expect(JSON.stringify(result)).not.toContain('do-not-echo');
    expect(gateway!.requests).toHaveLength(0);
  });

  it.each(['http://gateway.example.test/v1', 'http://192.168.0.10/v1'])(
    'refuses to send a key unencrypted to %s',
    async (baseUrl) => {
      const result = await probeGateway({ providerId: 'x', baseUrl, apiKey: 'sk-test-only' });
      expect(result.category).toBe('insecure-transport');
    },
  );
});
