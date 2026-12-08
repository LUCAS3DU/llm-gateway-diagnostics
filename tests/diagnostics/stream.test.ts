import { afterEach, describe, expect, it } from 'vitest';
import { measureStream } from '../../src/diagnostics/index.js';
import { delta, respond, startFakeGateway, stream, type FakeGateway } from '../helpers/server.js';

let gateway: FakeGateway | undefined;

afterEach(async () => {
  await gateway?.close();
  gateway = undefined;
});

async function measure(handler: Parameters<typeof startFakeGateway>[0], timeoutMs = 5000) {
  gateway = await startFakeGateway(handler);
  return measureStream(
    { providerId: 'openai-compatible', baseUrl: gateway.baseUrl, apiKey: 'sk-test-only' },
    { model: 'fake-model', maxTokens: 8, timeoutMs },
  );
}

const done = 'data: [DONE]\n\n';

describe('measureStream', () => {
  it('posts a streaming chat completion', async () => {
    let body = '';
    await measure((request, response) => {
      request.on('data', (chunk) => (body += String(chunk)));
      request.on('end', () => stream([delta({ content: 'ok' }), done])(request, response));
    });
    expect(gateway!.requests[0]).toMatchObject({ method: 'POST', url: '/v1/chat/completions' });
    expect(JSON.parse(body)).toMatchObject({ model: 'fake-model', stream: true, max_tokens: 8 });
  });

  it('separates time to first token from total time', async () => {
    const result = await measure(
      stream([delta({ role: 'assistant', content: '' }), delta({ content: 'a' }), delta({ content: 'b' }), done], {
        delayMs: 80,
      }),
    );
    expect(result.category).toBe('ok');
    // The role-only chunk at ~80 ms is not a token; the first one arrives at ~160 ms.
    expect(result.ttftMs).toBeGreaterThanOrEqual(140);
    expect(result.latencyMs! - result.ttftMs!).toBeGreaterThanOrEqual(130);
  });

  it.each(['reasoning_content', 'reasoning', 'refusal'])('counts %s as output', async (field) => {
    const result = await measure(stream([delta({ [field]: 'x' }), done]));
    expect(result.category).toBe('ok');
    expect(result.ttftMs).toBeDefined();
  });

  it('accepts a finish_reason without [DONE]', async () => {
    expect(await measure(stream([delta({ content: 'a' }), delta({}, 'stop')]))).toMatchObject({ category: 'ok' });
  });

  it.each([
    ['no-content', [delta({ role: 'assistant' }), done]],
    ['incomplete-stream', [delta({ content: 'a' })]],
    ['invalid-stream', ['data: {do-not-echo\n\n']],
    ['stream-error', ['data: {"error":{"message":"do-not-echo"}}\n\n']],
  ])('reports %s', async (category, chunks) => {
    const result = await measure(stream(chunks));
    expect(result.category).toBe(category);
    expect(JSON.stringify(result)).not.toContain('do-not-echo');
  });

  it('rejects a response that is not an event stream', async () => {
    expect(await measure(respond(200))).toMatchObject({ category: 'unexpected-response', status: 200 });
  });

  it('classifies HTTP errors without a token time', async () => {
    const result = await measure(respond(429));
    expect(result).toMatchObject({ category: 'rate-limit', status: 429 });
    expect(result).not.toHaveProperty('ttftMs');
  });

  it('times out mid-stream and keeps the time to first token', async () => {
    const result = await measure(stream([delta({ content: 'a' })], { end: false }), 300);
    expect(result.category).toBe('timeout');
    expect(result.ttftMs).toBeDefined();
  });

  it('reports a connection dropped mid-stream', async () => {
    const result = await measure((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      response.write(delta({ content: 'a' }), () => response.destroy());
    });
    expect(result.category).toBe('connection-reset');
  });
});
