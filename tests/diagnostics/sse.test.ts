import { describe, expect, it } from 'vitest';
import { readSseData } from '../../src/diagnostics/sse.js';

async function parse(...chunks: (string | Uint8Array)[]): Promise<string[]> {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      controller.close();
    },
  });
  const events: string[] = [];
  for await (const data of readSseData(body)) events.push(data);
  return events;
}

describe('readSseData', () => {
  it('yields one string per event', async () => {
    expect(await parse('data: a\n\ndata: b\n\n')).toEqual(['a', 'b']);
  });

  it('reassembles events split across chunks', async () => {
    expect(await parse('da', 'ta: hel', 'lo\n', '\n')).toEqual(['hello']);
  });

  it.each(['\r\n', '\r'])('accepts %j line endings', async (eol) => {
    expect(await parse(`data: a${eol}${eol}data: b${eol}${eol}`)).toEqual(['a', 'b']);
  });

  it('handles a CRLF split between chunks', async () => {
    expect(await parse('data: a\r', '\ndata: b\r', '\n\r', '\n')).toEqual(['a\nb']);
  });

  it('joins multiple data lines and ignores comments and other fields', async () => {
    expect(await parse(': keep-alive\n\nevent: x\nid: 1\ndata: a\ndata:b\n\n')).toEqual(['a\nb']);
  });

  it('decodes a character split between chunks', async () => {
    const bytes = new TextEncoder().encode('data: ç\n\n');
    expect(await parse(bytes.slice(0, 7), bytes.slice(7))).toEqual(['ç']);
  });

  it('drops an event that was not terminated', async () => {
    expect(await parse('data: a\n\ndata: partial')).toEqual(['a']);
  });

  it('refuses an event larger than the limit', async () => {
    await expect(parse(`data: ${'x'.repeat(1_100_000)}`)).rejects.toThrow('too large');
  });

  it('counts empty data lines against the limit', async () => {
    await expect(parse('data:\n'.repeat(1_100_000))).rejects.toThrow('too large');
  });
});
