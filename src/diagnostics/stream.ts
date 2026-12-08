import type { ResolvedProviderConfig } from '../config/index.js';
import { DEFAULT_TIMEOUT_MS, diagnoseFailure, diagnoseStatus, prepareRequest } from './request.js';
import { readSseData, SseLimitError } from './sse.js';
import type { Diagnosis, ProbeResult } from './types.js';

export const DEFAULT_MAX_TOKENS = 16;
const PROMPT = 'Reply with the single word: ok';
const OUTPUT_FIELDS = ['content', 'reasoning_content', 'reasoning', 'refusal', 'tool_calls'] as const;

export interface StreamOptions {
  readonly model: string;
  readonly maxTokens?: number;
  readonly timeoutMs?: number;
}

interface Chunk {
  error?: unknown;
  choices?: { delta?: Record<string, unknown>; finish_reason?: unknown }[];
}

function hasOutput(delta: Record<string, unknown> | undefined): boolean {
  return OUTPUT_FIELDS.some((field) => {
    const value = delta?.[field];
    return (typeof value === 'string' || Array.isArray(value)) && value.length > 0;
  });
}

async function readStream(
  body: ReadableStream<Uint8Array>,
  onFirstToken: () => void,
): Promise<Diagnosis> {
  let sawOutput = false;
  let finished = false;
  for await (const data of readSseData(body)) {
    if (data === '[DONE]') {
      finished = true;
      break;
    }
    let chunk: Chunk | null;
    try {
      chunk = JSON.parse(data) as Chunk | null;
    } catch {
      return { category: 'invalid-stream', detail: 'The stream contained an event that is not valid JSON.' };
    }
    if (chunk?.error) return { category: 'stream-error', detail: 'The gateway reported an error inside the stream.' };
    const choice = chunk?.choices?.[0];
    if (!sawOutput && hasOutput(choice?.delta)) {
      sawOutput = true;
      onFirstToken();
    }
    if (choice?.finish_reason) finished = true;
  }
  if (!finished) return { category: 'incomplete-stream', detail: 'The stream ended before the completion finished.' };
  return sawOutput
    ? { category: 'ok', detail: 'The stream completed.' }
    : { category: 'no-content', detail: 'The stream completed without any model output.' };
}

/**
 * Sends one streaming chat completion (OpenAI-compatible). This RUNS A MODEL and may be billed.
 * ttftMs is the time to the first chunk with output; latencyMs is the time until the stream ends.
 */
export async function measureStream(
  config: ResolvedProviderConfig,
  { model, maxTokens = DEFAULT_MAX_TOKENS, timeoutMs = DEFAULT_TIMEOUT_MS }: StreamOptions,
): Promise<ProbeResult> {
  const request = prepareRequest(config, 'chat/completions');
  if ('refused' in request) return request.refused;
  request.headers.set('accept', 'text/event-stream');
  request.headers.set('content-type', 'application/json');

  const startedAt = performance.now();
  const elapsed = () => Math.round(performance.now() - startedAt);
  let status: number | undefined;
  let ttftMs: number | undefined;
  const finish = (diagnosis: Diagnosis): ProbeResult => ({
    ...diagnosis,
    ...(status === undefined ? {} : { status }),
    ...(ttftMs === undefined ? {} : { ttftMs }),
    latencyMs: elapsed(),
  });

  try {
    const response = await fetch(request.url, {
      method: 'POST',
      headers: request.headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model,
        stream: true,
        max_tokens: maxTokens,
        messages: [{ role: 'user', content: PROMPT }],
      }),
    });
    status = response.status;
    if (!response.ok) {
      await response.body?.cancel();
      return finish(diagnoseStatus(response));
    }
    if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
      await response.body?.cancel();
      return finish({ category: 'unexpected-response', detail: 'Success status without an event stream.' });
    }
    return finish(
      await readStream(response.body, () => {
        ttftMs = elapsed();
      }),
    );
  } catch (error) {
    if (error instanceof SseLimitError) {
      return finish({ category: 'invalid-stream', detail: 'The stream contained an event that is too large.' });
    }
    return finish(diagnoseFailure(error, timeoutMs));
  }
}
