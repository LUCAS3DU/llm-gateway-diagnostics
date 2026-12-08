const MAX_EVENT_CHARS = 1_000_000;

export class SseLimitError extends Error {
  constructor() {
    super('Server-sent event too large');
  }
}

/** Yields the data of each server-sent event. An event not closed by a blank line is discarded. */
export async function* readSseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  let data: string[] = [];
  let size = 0;

  function* consume(atEnd: boolean): Generator<string> {
    // A trailing CR may be the first half of a CRLF, so wait for more input before splitting on it.
    const held = !atEnd && buffer.endsWith('\r') ? '\r' : '';
    const lines = buffer.slice(0, buffer.length - held.length).split(/\r\n|\r|\n/);
    buffer = (lines.pop() ?? '') + held;

    for (const line of lines) {
      if (line === '') {
        if (data.length > 0) yield data.join('\n');
        data = [];
        size = 0;
      } else if (line.startsWith('data:')) {
        const value = line.slice(line.startsWith('data: ') ? 6 : 5);
        data.push(value);
        size += value.length + 1;
      }
    }
    if (size + buffer.length > MAX_EVENT_CHARS) throw new SseLimitError();
  }

  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    yield* consume(false);
  }
  buffer += decoder.decode();
  yield* consume(true);
}
